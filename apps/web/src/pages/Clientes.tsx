import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import type { Endereco, Paginado } from '../lib/tipos';
import { documento } from '../lib/formato';
import { Cabecalho, CaixaErro, Carregando, Chip, Modal, useToast, Vazio } from '../components/ui';

interface ClienteLista {
  id: string; numero: string; nome: string; razaoSocial?: string | null; documento: string; tipo: 'PF' | 'PJ';
  prospecto: boolean; ativo: boolean; enderecos: Endereco[]; telefones: { numero: string }[];
  _count: { ordens: number; contratos: number };
}
interface Rota { id: string; nome: string }

// Os 23 tipos de endereço em uso no Benu (pergunta E3 do kit: dá para agrupar?)
const TIPOS_ENDERECO = ['ACADEMIA', 'Apartamento', 'Bloco', 'CAMINHÃO', 'Casa', 'Clínicas', 'Condomínio', 'ESCOLA', 'Escritório', 'FARMÁCIA', 'Galpão', 'HOTEL/POUSADA', 'IGREJA', 'INDÚSTRIA', 'LANCHONETE', 'Loja', 'Lote', 'MARMITARIA', 'OBRA/CONSTRUÇÃO', 'Padaria', 'Restaurante', 'Sala comercial', 'Supermercado'];
const COMO_ENCONTROU = ['Indicação de cliente', 'Google', 'Instagram', 'Fachada / placa', 'Cliente antigo', 'Parceria (imobiliária)', 'Panfleto'];

export default function Clientes() {
  const navegar = useNavigate();
  const [q, setQ] = useState('');
  const [situacao, setSituacao] = useState('');
  const [novo, setNovo] = useState(false);

  const p = new URLSearchParams({ porPagina: '50' });
  if (q.trim()) p.set('q', q.trim());
  if (situacao) p.set('situacao', situacao);
  const lista = useQuery({ queryKey: ['clientes', p.toString()], queryFn: () => api<Paginado<ClienteLista>>(`/clientes?${p}`) });

  return (
    <>
      <Cabecalho grupo="COMERCIAL" titulo="Clientes" sub={lista.data ? `${lista.data.total} cadastrados` : undefined}
        acoes={<button onClick={() => setNovo(true)} className="btn btn-pri btn-md">+ Novo cliente</button>} />

      <div className="card overflow-hidden">
        <div className="grid gap-2 border-b border-ink-100 p-4 sm:grid-cols-3">
          <input className="fld sm:col-span-2" placeholder="Nome, CNPJ/CPF ou nº do cliente…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="fld" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
            <option value="">Todas as situações</option><option value="ativo">Ativos</option>
            <option value="prospecto">Prospectos</option><option value="inativo">Inativos</option>
          </select>
        </div>
        {lista.error && <div className="p-4"><CaixaErro erro={lista.error} /></div>}
        {lista.isLoading ? <Carregando /> : !lista.data?.itens.length ? (
          <div className="p-4"><Vazio icone="👥" texto="Nenhum cliente encontrado." acao={<button onClick={() => setNovo(true)} className="btn btn-pri btn-sm">Cadastrar cliente</button>} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="tb">
              <thead><tr><th>Nº</th><th>Cliente</th><th>CPF / CNPJ</th><th>Tipo de local</th><th>Rota</th><th>Situação</th><th className="text-center">OS</th></tr></thead>
              <tbody>
                {lista.data.itens.map((c) => {
                  const e = c.enderecos[0];
                  return (
                    <tr key={c.id} className="cursor-pointer" onClick={() => navegar(`/clientes/${c.id}`)}>
                      <td className="font-mono text-xs text-ink-400">{c.numero}</td>
                      <td><span className="block font-bold text-ink-900">{c.nome}</span><span className="block text-[11px] text-ink-400">{c.razaoSocial ?? c.tipo}</span></td>
                      <td className="font-mono text-xs">{documento(c.documento)}</td>
                      <td>{e ? <Chip ativo>{e.tipo}</Chip> : '—'}</td>
                      <td className="text-xs text-ink-600">{e?.rota?.nome ?? '—'}</td>
                      <td>{c.prospecto ? <Chip>Prospecto</Chip> : c.ativo ? <Chip ativo>Ativo</Chip> : <Chip>Inativo</Chip>}</td>
                      <td className="num text-center font-bold">{c._count.ordens}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {novo && <NovoCliente aoFechar={() => setNovo(false)} aoCriar={(id) => navegar(`/clientes/${id}`)} />}
    </>
  );
}

function NovoCliente({ aoFechar, aoCriar }: { aoFechar: () => void; aoCriar: (id: string) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const rotas = useQuery({ queryKey: ['rotas'], queryFn: () => api<Rota[]>('/catalogo/rotas') });
  const [f, setF] = useState({
    tipo: 'PJ', documento: '', nome: '', razaoSocial: '', inscEstadual: '', isentoIE: false, comoEncontrou: '', prospecto: false, observacoes: '',
    cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: 'João Pessoa', uf: 'PB', tipoEndereco: 'Restaurante', rotaId: '', areaM2: '',
    telefone: '', telTipo: 'WhatsApp', contatoNome: '', contatoCargo: '', email: '',
  });
  const m = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));

  const salvar = useMutation({
    mutationFn: () => api<{ id: string; nome: string }>('/clientes', {
      metodo: 'POST',
      corpo: {
        tipo: f.tipo, documento: f.documento, nome: f.nome, razaoSocial: f.razaoSocial || undefined,
        inscEstadual: f.inscEstadual || undefined, isentoIE: f.isentoIE, comoEncontrou: f.comoEncontrou || undefined,
        prospecto: f.prospecto, observacoes: f.observacoes || undefined,
        endereco: {
          logradouro: f.logradouro, numero: f.numero, complemento: f.complemento || undefined, bairro: f.bairro,
          cidade: f.cidade, uf: f.uf, cep: f.cep, tipo: f.tipoEndereco, rotaId: f.rotaId || undefined,
          areaM2: f.areaM2 ? Number(f.areaM2) : undefined,
        },
        telefone: { numero: f.telefone, tipo: f.telTipo },
        contato: f.contatoNome ? { nome: f.contatoNome, cargo: f.contatoCargo || undefined, email: f.email || undefined } : undefined,
      },
    }),
    onSuccess: (c) => { qc.invalidateQueries({ queryKey: ['clientes'] }); toast(`${c.nome} cadastrado`); aoFechar(); aoCriar(c.id); },
  });

  return (
    <Modal aberto aoFechar={aoFechar} grupo="Comercial" titulo="Novo cliente" largura="max-w-3xl"
      rodape={<>
        <button onClick={() => salvar.mutate()} disabled={salvar.isPending} className="btn btn-pri btn-lg">{salvar.isPending ? 'Salvando…' : 'Salvar cliente'}</button>
        <button onClick={aoFechar} className="btn btn-gh btn-md ml-auto">Cancelar</button>
      </>}>
      <div className="space-y-6">
        <fieldset>
          <legend className="mb-3 text-sm font-bold uppercase tracking-wide text-ink-900">Identificação</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <div><label className="lbl">Tipo *</label><select className="fld" value={f.tipo} onChange={(e) => m('tipo', e.target.value)}><option value="PJ">Pessoa Jurídica</option><option value="PF">Pessoa Física</option></select></div>
            <div><label className="lbl">{f.tipo === 'PJ' ? 'CNPJ' : 'CPF'} *</label><input className="fld" value={f.documento} onChange={(e) => m('documento', e.target.value)} /></div>
            <div><label className="lbl">Como encontrou</label><select className="fld" value={f.comoEncontrou} onChange={(e) => m('comoEncontrou', e.target.value)}><option value="">—</option>{COMO_ENCONTROU.map((c) => <option key={c}>{c}</option>)}</select></div>
            <div className="sm:col-span-2"><label className="lbl">{f.tipo === 'PJ' ? 'Nome fantasia' : 'Nome'} *</label><input className="fld" value={f.nome} onChange={(e) => m('nome', e.target.value)} /></div>
            <div><label className="lbl">Situação</label><select className="fld" value={f.prospecto ? 'p' : 'a'} onChange={(e) => m('prospecto', e.target.value === 'p')}><option value="a">Cliente</option><option value="p">Prospecto</option></select></div>
            {f.tipo === 'PJ' && <>
              <div className="sm:col-span-2"><label className="lbl">Razão social</label><input className="fld" value={f.razaoSocial} onChange={(e) => m('razaoSocial', e.target.value)} /></div>
              <div><label className="lbl">Inscrição estadual</label><input className="fld" disabled={f.isentoIE} value={f.inscEstadual} onChange={(e) => m('inscEstadual', e.target.value)} />
                <label className="mt-1.5 flex items-center gap-1.5 text-xs text-ink-600"><input type="checkbox" checked={f.isentoIE} onChange={(e) => m('isentoIE', e.target.checked)} /> Isento</label></div>
            </>}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-3 text-sm font-bold uppercase tracking-wide text-ink-900">Endereço principal</legend>
          <div className="grid gap-4 sm:grid-cols-4">
            <div><label className="lbl">CEP *</label><input className="fld" value={f.cep} onChange={(e) => m('cep', e.target.value)} placeholder="58000-000" /></div>
            <div className="sm:col-span-2"><label className="lbl">Logradouro *</label><input className="fld" value={f.logradouro} onChange={(e) => m('logradouro', e.target.value)} /></div>
            <div><label className="lbl">Número *</label><input className="fld" value={f.numero} onChange={(e) => m('numero', e.target.value)} /></div>
            <div><label className="lbl">Complemento</label><input className="fld" value={f.complemento} onChange={(e) => m('complemento', e.target.value)} /></div>
            <div><label className="lbl">Bairro *</label><input className="fld" value={f.bairro} onChange={(e) => m('bairro', e.target.value)} /></div>
            <div><label className="lbl">Cidade *</label><input className="fld" value={f.cidade} onChange={(e) => m('cidade', e.target.value)} /></div>
            <div><label className="lbl">UF *</label><input className="fld" maxLength={2} value={f.uf} onChange={(e) => m('uf', e.target.value)} /></div>
            <div><label className="lbl">Tipo de local *</label><select className="fld" value={f.tipoEndereco} onChange={(e) => m('tipoEndereco', e.target.value)}>{TIPOS_ENDERECO.map((t) => <option key={t}>{t}</option>)}</select></div>
            <div><label className="lbl">Rota</label><select className="fld" value={f.rotaId} onChange={(e) => m('rotaId', e.target.value)}><option value="">—</option>{rotas.data?.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}</select></div>
            <div><label className="lbl">Área (m²)</label><input className="fld num" inputMode="numeric" value={f.areaM2} onChange={(e) => m('areaM2', e.target.value)} /></div>
          </div>
          <p className="mt-2 text-xs text-ink-400">As coordenadas do endereço são o que permite conferir o GPS do técnico. Sem elas, a leitura de QR não verifica distância.</p>
        </fieldset>

        <fieldset>
          <legend className="mb-3 text-sm font-bold uppercase tracking-wide text-ink-900">Contato</legend>
          <div className="grid gap-4 sm:grid-cols-4">
            <div><label className="lbl">Telefone *</label><input className="fld" value={f.telefone} onChange={(e) => m('telefone', e.target.value)} placeholder="(83) 90000-0000" /></div>
            <div><label className="lbl">Tipo</label><select className="fld" value={f.telTipo} onChange={(e) => m('telTipo', e.target.value)}><option>WhatsApp</option><option>Celular</option><option>Fixo</option></select></div>
            <div><label className="lbl">Contato p/ OS</label><input className="fld" value={f.contatoNome} onChange={(e) => m('contatoNome', e.target.value)} /></div>
            <div><label className="lbl">Cargo</label><input className="fld" value={f.contatoCargo} onChange={(e) => m('contatoCargo', e.target.value)} /></div>
            <div className="sm:col-span-2"><label className="lbl">E-mail</label><input type="email" className="fld" value={f.email} onChange={(e) => m('email', e.target.value)} /></div>
            <div className="sm:col-span-4"><label className="lbl">Observações internas</label><textarea className="fld min-h-[60px]" value={f.observacoes} onChange={(e) => m('observacoes', e.target.value)} /></div>
          </div>
        </fieldset>

        {salvar.error && <CaixaErro erro={salvar.error} />}
      </div>
    </Modal>
  );
}
