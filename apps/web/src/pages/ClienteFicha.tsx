import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { EstadoParcela, Endereco, PontoQR, StatusOS } from '../lib/tipos';
import { brl, data, documento } from '../lib/formato';
import { CaixaErro, Campo, Carregando, Chip, Kpi, Modal, Secao, SeloParcela, SeloStatus, useToast, Vazio } from '../components/ui';
import AgendarModal from '../components/AgendarModal';

interface Ficha {
  id: string; numero: string; tipo: 'PF' | 'PJ'; documento: string; nome: string; razaoSocial?: string | null;
  inscEstadual?: string | null; isentoIE: boolean; comoEncontrou?: string | null; prospecto: boolean; ativo: boolean;
  observacoes?: string | null; criadoEm: string;
  enderecos: Endereco[];
  telefones: { id: string; numero: string; tipo: string; funcao?: string | null }[];
  contatos: { id: string; nome: string; cargo?: string | null; telefone?: string | null; email?: string | null; paraOS: boolean }[];
  pontos: (PontoQR & { enderecoId: string; instaladoEm: string })[];
  contratos: { id: string; numero: string; situacao: string; valorMensal: number; inicio: string; fim: string }[];
  ordens: { id: string; numero: number; dataAgendada: string; status: StatusOS; valor: number; tipoServico: { nome: string }; tecnico: { nome: string } }[];
  parcelas: { id: string; vencimento: string; valor: number; estado: EstadoParcela; forma: string }[];
}

type Aba = 'cadastro' | 'enderecos' | 'pontos' | 'historico' | 'financeiro';

export default function ClienteFicha() {
  const { id } = useParams();
  const [aba, setAba] = useState<Aba>('cadastro');
  const [agendar, setAgendar] = useState(false);
  const [novoPonto, setNovoPonto] = useState(false);
  const q = useQuery({ queryKey: ['cliente', id], queryFn: () => api<Ficha>(`/clientes/${id}`) });

  if (q.isLoading) return <Carregando />;
  if (q.error || !q.data) return <CaixaErro erro={q.error} />;
  const c = q.data;
  const faturado = c.ordens.filter((o) => o.status === 'CONCLUIDO').reduce((s, o) => s + o.valor, 0);
  const atraso = c.parcelas.filter((p) => p.estado === 'EM_ATRASO');

  const abas: [Aba, string][] = [['cadastro', 'Cadastro'], ['enderecos', 'Endereços e contatos'], ['pontos', `Pontos QR (${c.pontos.length})`], ['historico', `Histórico (${c.ordens.length})`], ['financeiro', 'Financeiro']];

  return (
    <>
      <div className="mb-4"><Link to="/clientes" className="text-sm font-semibold text-ink-500 hover:text-ink-900">← Clientes</Link></div>
      <div className="card overflow-hidden">
        <div className="relative overflow-hidden bg-ink-900 p-6 text-white">
          <div className="absolute -right-12 -top-12 h-48 w-48 rounded-full bg-brand-500/20 blur-2xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs text-ink-400">{c.tipo === 'PJ' ? 'Pessoa Jurídica' : 'Pessoa Física'} · {c.numero}</div>
              <h1 className="text-3xl font-extrabold tracking-tight">{c.nome}</h1>
              <div className="mt-2 flex flex-wrap gap-2">
                {c.prospecto ? <Chip>Prospecto</Chip> : <span className="rounded-md bg-brand-500 px-2 py-0.5 text-[10px] font-bold text-ink-900">Ativo</span>}
                {c.enderecos[0] && <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold">{c.enderecos[0].tipo}</span>}
              </div>
            </div>
            <button onClick={() => setAgendar(true)} className="btn btn-pri btn-md">📅 Agendar serviço</button>
          </div>
        </div>

        <div className="flex overflow-x-auto border-b border-ink-200 px-2">
          {abas.map(([k, n]) => <button key={k} onClick={() => setAba(k)} className={`whitespace-nowrap border-b-[2.5px] px-4 py-3 text-sm font-bold ${aba === k ? 'border-brand-500 text-ink-900' : 'border-transparent text-ink-500 hover:text-ink-900'}`}>{n}</button>)}
        </div>

        <div className="p-6">
          {aba === 'cadastro' && (
            <>
              <Secao titulo="Identificação">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Campo rotulo={c.tipo === 'PJ' ? 'CNPJ' : 'CPF'} valor={documento(c.documento)} />
                  <Campo rotulo="Razão social" valor={c.razaoSocial} />
                  <Campo rotulo="Inscrição estadual" valor={c.isentoIE ? 'Isento' : c.inscEstadual} />
                  <Campo rotulo="Como encontrou" valor={c.comoEncontrou} />
                  <Campo rotulo="Cliente desde" valor={data(c.criadoEm)} />
                </div>
              </Secao>
              {c.observacoes && <Secao titulo="Observações internas"><p className="rounded-xl bg-ink-50 p-4 text-sm text-ink-700">{c.observacoes}</p></Secao>}
            </>
          )}

          {aba === 'enderecos' && (
            <>
              <Secao titulo="Endereços">
                <div className="space-y-3">{c.enderecos.map((e) => (
                  <div key={e.id} className={`rounded-xl border p-4 ${e.principal ? 'border-brand-500 ring-1 ring-brand-500' : 'border-ink-200'}`}>
                    <div className="font-bold text-ink-900">{e.logradouro}, {e.numero}{e.complemento ? ` — ${e.complemento}` : ''}</div>
                    <div className="text-sm text-ink-500">{e.bairro} · {e.cidade}/{e.uf} · CEP {e.cep}</div>
                    <div className="mt-2 flex flex-wrap gap-1.5"><Chip ativo>{e.tipo}</Chip>{e.rota && <Chip>{e.rota.nome}</Chip>}{e.areaM2 && <Chip>{e.areaM2} m²</Chip>}
                      {e.lat ? <Chip>GPS cadastrado</Chip> : <span className="rounded-md bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-900 ring-1 ring-brand-300">sem coordenadas</span>}</div>
                  </div>
                ))}</div>
              </Secao>
              <Secao titulo="Telefones e contatos">
                <div className="space-y-2">
                  {c.telefones.map((t) => <div key={t.id} className="flex items-center gap-3 rounded-lg border border-ink-200 p-3 text-sm"><span className="num font-semibold">{t.numero}</span><Chip ativo={t.tipo === 'WhatsApp'}>{t.tipo}</Chip><span className="text-ink-500">{t.funcao}</span></div>)}
                  {c.contatos.map((ct) => <div key={ct.id} className="flex items-center gap-3 rounded-lg border border-ink-200 p-3 text-sm"><span className="font-semibold text-ink-900">{ct.nome}</span><span className="text-ink-500">{ct.cargo}</span><span className="text-ink-400">{ct.email}</span>{ct.paraOS && <span className="ml-auto"><Chip ativo>Contato p/ OS</Chip></span>}</div>)}
                </div>
              </Secao>
            </>
          )}

          {aba === 'pontos' && (
            <Secao titulo="Pontos monitorados" extra={<button onClick={() => setNovoPonto(true)} className="btn btn-pri btn-sm">+ Instalar ponto</button>}>
              {c.pontos.length === 0 ? <Vazio icone="🏷️" texto="Nenhum ponto instalado. Pontos com QR são usados em desratização e MIP." /> : (
                <div className="overflow-x-auto rounded-xl border border-ink-200">
                  <table className="tb">
                    <thead><tr><th>Código</th><th>Tipo</th><th>Local</th><th>Conteúdo da etiqueta</th><th>Instalado</th></tr></thead>
                    <tbody>{c.pontos.map((p) => (
                      <tr key={p.id}><td className="font-mono text-xs font-bold">{p.codigo}</td><td className="text-xs">{p.tipo}</td><td className="text-ink-600">{p.local}</td><td className="font-mono text-xs">{p.codigoQR}</td><td className="num text-xs">{data(p.instaladoEm)}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </Secao>
          )}

          {aba === 'historico' && (
            <>
              <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
                <Kpi titulo="Atendimentos" valor={c.ordens.length} />
                <Kpi titulo="Faturado" valor={brl(faturado)} />
                <Kpi titulo="Contratos" valor={c.contratos.length} />
              </div>
              {c.ordens.length === 0 ? <Vazio icone="📄" texto="Sem atendimentos." /> : (
                <div className="space-y-1">{c.ordens.map((o) => (
                  <Link key={o.id} to={`/os/${o.id}`} className="flex items-center gap-3 rounded-xl border border-ink-200 p-3 transition hover:border-ink-900">
                    <span className="num w-20 text-sm font-extrabold text-ink-900">{data(o.dataAgendada)}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{o.tipoServico.nome}</span><span className="block text-[11px] text-ink-400">OS #{o.numero} · {o.tecnico.nome}</span></span>
                    <SeloStatus s={o.status} />
                  </Link>
                ))}</div>
              )}
            </>
          )}

          {aba === 'financeiro' && (
            <>
              {atraso.length > 0 && <div className="mb-4 rounded-xl bg-brand-500 p-4 text-sm font-semibold text-ink-900">{atraso.length} parcela(s) em atraso — {brl(atraso.reduce((s, p) => s + p.valor, 0))}</div>}
              {c.parcelas.length === 0 ? <Vazio icone="💰" texto="Sem lançamentos." /> : (
                <div className="overflow-x-auto rounded-xl border border-ink-200">
                  <table className="tb">
                    <thead><tr><th>Vencimento</th><th>Valor</th><th>Forma</th><th>Situação</th></tr></thead>
                    <tbody>{c.parcelas.map((p) => <tr key={p.id}><td className="num">{data(p.vencimento)}</td><td className="num font-bold">{brl(p.valor)}</td><td>{p.forma}</td><td><SeloParcela s={p.estado} /></td></tr>)}</tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {agendar && <AgendarModal aberto inicial={{ clienteId: c.id }} aoFechar={() => setAgendar(false)} />}
      {novoPonto && <NovoPonto clienteId={c.id} enderecos={c.enderecos} aoFechar={() => setNovoPonto(false)} />}
    </>
  );
}

function NovoPonto({ clienteId, enderecos, aoFechar }: { clienteId: string; enderecos: Endereco[]; aoFechar: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({ enderecoId: enderecos[0]?.id ?? '', codigo: '', tipo: 'PPI (porta-isca externo)', local: '' });
  const salvar = useMutation({
    mutationFn: () => api<PontoQR>(`/clientes/${clienteId}/pontos`, { metodo: 'POST', corpo: f }),
    onSuccess: (p) => { qc.invalidateQueries({ queryKey: ['cliente', clienteId] }); toast(`Ponto ${p.codigo} criado — etiqueta ${p.codigoQR}`); aoFechar(); },
  });
  return (
    <Modal aberto aoFechar={aoFechar} grupo="Pontos monitorados" titulo="Instalar ponto" largura="max-w-md"
      rodape={<button disabled={!f.codigo || !f.local || salvar.isPending} onClick={() => salvar.mutate()} className="btn btn-pri btn-lg w-full">Criar ponto e gerar QR</button>}>
      <div className="space-y-4">
        <div><label className="lbl">Endereço</label><select className="fld" value={f.enderecoId} onChange={(e) => setF({ ...f, enderecoId: e.target.value })}>{enderecos.map((e) => <option key={e.id} value={e.id}>{e.logradouro}, {e.numero}</option>)}</select></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="lbl">Código</label><input className="fld" placeholder="PPI-05" value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} /></div>
          <div><label className="lbl">Tipo</label><select className="fld" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
            {['PPI (porta-isca externo)', 'Estação de monitoramento', 'Armadilha luminosa', 'Armadilha adesiva', 'Feromônio'].map((t) => <option key={t}>{t}</option>)}</select></div>
        </div>
        <div><label className="lbl">Local</label><input className="fld" placeholder="Doca de recebimento" value={f.local} onChange={(e) => setF({ ...f, local: e.target.value })} /></div>
        <p className="text-xs text-ink-400">O conteúdo do QR é gerado automaticamente. A impressão das etiquetas é o próximo passo (ainda não implementado).</p>
        {salvar.error && <CaixaErro erro={salvar.error} />}
      </div>
    </Modal>
  );
}
