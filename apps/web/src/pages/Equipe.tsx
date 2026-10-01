import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { Papel } from '../lib/tipos';
import { dataHora } from '../lib/formato';
import { Avatar, Cabecalho, CaixaErro, Carregando, Chip, Modal, useToast } from '../components/ui';

interface Membro {
  id: string; nome: string; email: string; papel: Papel; cargo?: string | null; telefone?: string | null;
  registroCRQ?: string | null; comissaoPct: number; ativo: boolean; ultimoLogin?: string | null;
  centroVeiculo?: { nome: string } | null;
}

const PAPEIS: Record<Papel, { nome: string; desc: string }> = {
  ADMIN: { nome: 'Administrador', desc: 'Tudo, inclusive equipe e baixa manual.' },
  OPERADOR: { nome: 'Operador', desc: 'Comercial, agenda, contratos e cobrança.' },
  RT: { nome: 'Resp. Técnico', desc: 'Agenda, OS, estoque e catálogos técnicos.' },
  TECNICO: { nome: 'Técnico', desc: 'Só as próprias OS, pelo celular.' },
};

export default function Equipe() {
  const qc = useQueryClient();
  const toast = useToast();
  const [novo, setNovo] = useState(false);
  const lista = useQuery({
    queryKey: ['equipe'],
    queryFn: () => api<{ itens: Membro[]; responsavelTecnicoId: string | null }>('/equipe'),
  });
  const membros = lista.data?.itens;

  // O RT da empresa é um só e entra sozinho em toda OS: por isso ele é
  // definido aqui, e não a cada agendamento.
  const definirRT = useMutation({
    mutationFn: (usuarioId: string | null) => api('/equipe/responsavel-tecnico', { metodo: 'PUT', corpo: { usuarioId } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['equipe'] }); toast('Responsável Técnico da empresa atualizado'); },
    onError: (e) => toast(e.message, true),
  });

  const alternar = useMutation({
    mutationFn: (m: Membro) => api(`/equipe/${m.id}`, { metodo: 'PATCH', corpo: { ativo: !m.ativo } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['equipe'] }); toast('Acesso atualizado. Sessões encerradas.'); },
    onError: (e) => toast(e.message, true),
  });

  return (
    <>
      <Cabecalho grupo="GESTÃO" titulo="Equipe e acessos" sub="4 papéis fixos. Desativar derruba todas as sessões na hora."
        acoes={<button onClick={() => setNovo(true)} className="btn btn-pri btn-md">+ Novo funcionário</button>} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(Object.keys(PAPEIS) as Papel[]).map((p) => (
          <div key={p} className="card p-4">
            <div className="font-extrabold text-ink-900">{PAPEIS[p].nome}</div>
            <div className="mt-1 text-xs text-ink-500">{PAPEIS[p].desc}</div>
            <div className="num mt-3 text-2xl font-extrabold text-ink-900">{membros?.filter((m) => m.papel === p && m.ativo).length ?? '—'}</div>
          </div>
        ))}
      </div>

      <div className="card mb-6 p-4">
        <div className="text-[11px] font-extrabold uppercase tracking-[.14em] text-ink-900">Responsável Técnico da empresa</div>
        <p className="mt-1 text-xs text-ink-500">
          Entra sozinho em toda ordem de serviço criada e é quem assina o certificado.
          Quem agenda não escolhe mais.
        </p>
        <select className="fld mt-3 max-w-md" disabled={definirRT.isPending}
          value={lista.data?.responsavelTecnicoId ?? ''}
          onChange={(e) => definirRT.mutate(e.target.value || null)}>
          <option value="">— nenhum definido —</option>
          {membros?.filter((m) => m.papel === 'RT' && m.ativo).map((m) => (
            <option key={m.id} value={m.id}>{m.nome}{m.registroCRQ ? ` · ${m.registroCRQ}` : ''}</option>
          ))}
        </select>
        {!lista.data?.responsavelTecnicoId && !lista.isLoading && (
          <p className="mt-2 text-xs font-bold text-ink-900">
            Sem RT definido, as ordens novas ficam sem responsável técnico no certificado.
          </p>
        )}
      </div>

      <div className="card overflow-hidden">
        {lista.error && <div className="p-4"><CaixaErro erro={lista.error} /></div>}
        {lista.isLoading ? <Carregando /> : (
          <div className="overflow-x-auto">
            <table className="tb">
              <thead><tr><th>Funcionário</th><th>Papel</th><th>Contato</th><th>Registro</th><th>Veículo</th><th>Último acesso</th><th>Situação</th><th /></tr></thead>
              <tbody>{membros?.map((m) => (
                <tr key={m.id} className={m.ativo ? '' : 'opacity-50'}>
                  <td><span className="flex items-center gap-2.5"><Avatar nome={m.nome} /><span><span className="block font-bold text-ink-900">{m.nome}</span><span className="block text-[11px] text-ink-400">{m.cargo}</span></span></span></td>
                  <td><Chip ativo={m.papel === 'ADMIN'}>{PAPEIS[m.papel].nome}</Chip></td>
                  <td className="text-xs">{m.email}<span className="block text-ink-400">{m.telefone}</span></td>
                  <td className="font-mono text-xs">{m.registroCRQ ?? '—'}</td>
                  <td className="text-xs">{m.centroVeiculo?.nome ?? '—'}</td>
                  <td className="num text-xs">{m.ultimoLogin ? dataHora(m.ultimoLogin) : 'nunca'}</td>
                  <td>{m.ativo ? <Chip ativo>Ativo</Chip> : <Chip>Inativo</Chip>}</td>
                  <td><button disabled={alternar.isPending} onClick={() => { if (confirm(`${m.ativo ? 'Desativar' : 'Reativar'} ${m.nome}?`)) alternar.mutate(m); }} className="btn btn-gh btn-sm">{m.ativo ? 'Desativar' : 'Reativar'}</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>

      {novo && <NovoMembro aoFechar={() => setNovo(false)} />}
    </>
  );
}

function NovoMembro({ aoFechar }: { aoFechar: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({ nome: '', email: '', papel: 'TECNICO' as Papel, cargo: '', telefone: '', registroCRQ: '', senhaInicial: '' });
  const salvar = useMutation({
    mutationFn: () => api('/equipe', { metodo: 'POST', corpo: { ...f, cargo: f.cargo || undefined, telefone: f.telefone || undefined, registroCRQ: f.registroCRQ || undefined } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['equipe'] }); toast(f.papel === 'TECNICO' ? 'Técnico criado com veículo de estoque' : 'Funcionário criado'); aoFechar(); },
  });
  return (
    <Modal aberto aoFechar={aoFechar} grupo="Equipe" titulo="Novo funcionário" largura="max-w-lg"
      rodape={<button disabled={salvar.isPending} onClick={() => salvar.mutate()} className="btn btn-pri btn-lg w-full">Criar acesso</button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="lbl">Nome completo *</label><input className="fld" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></div>
        <div><label className="lbl">E-mail *</label><input type="email" className="fld" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div><label className="lbl">Papel *</label><select className="fld" value={f.papel} onChange={(e) => setF({ ...f, papel: e.target.value as Papel })}>{(Object.keys(PAPEIS) as Papel[]).map((p) => <option key={p} value={p}>{PAPEIS[p].nome}</option>)}</select></div>
        <div><label className="lbl">Cargo</label><input className="fld" value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value })} /></div>
        <div><label className="lbl">Telefone</label><input className="fld" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} /></div>
        {f.papel === 'RT' && <div className="sm:col-span-2"><label className="lbl">Registro CRQ / CREA</label><input className="fld" value={f.registroCRQ} onChange={(e) => setF({ ...f, registroCRQ: e.target.value })} /></div>}
        <div className="sm:col-span-2"><label className="lbl">Senha inicial * (mín. 10 caracteres)</label><input type="password" autoComplete="new-password" className="fld" value={f.senhaInicial} onChange={(e) => setF({ ...f, senhaInicial: e.target.value })} />
          <p className="mt-1 text-xs text-ink-400">Entregue pessoalmente. O funcionário pode trocar depois.</p></div>
        {salvar.error && <div className="sm:col-span-2"><CaixaErro erro={salvar.error} /></div>}
      </div>
    </Modal>
  );
}
