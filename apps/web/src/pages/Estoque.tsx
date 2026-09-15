import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { Produto } from '../lib/tipos';
import { data, dataHora, isoLocal, nomeCurto, qtd, somarDias } from '../lib/formato';
import { Cabecalho, CaixaErro, Carregando, Chip, Kpi, Modal, useToast, Vazio } from '../components/ui';

interface Centro { id: string; nome: string; tipo: 'DEPOSITO' | 'VEICULO'; responsavel?: { nome: string } | null }
interface Saldo { id: string; quantidade: number; centroId: string; produtoId: string; loteId: string; centro: Centro; produto: Produto; lote: { id: string; codigo: string; validade: string | null } }
interface Movimento {
  id: string; tipo: string; quantidade: number; criadoEm: string; documento?: string | null; observacao?: string | null;
  produto: { nome: string; unidade: string }; lote?: { codigo: string } | null;
  origem?: { nome: string } | null; destino?: { nome: string } | null; usuario?: { nome: string } | null; ordem?: { id: string; numero: number } | null;
}
interface Alertas { abaixoDoMinimo: { produtoId: string; nome: string; saldo: number; minimo: number }[]; lotesVencendo: { loteId: string; codigo: string; produto: string; validade: string; vencido: boolean }[] }

const ICONE: Record<string, string> = { ENTRADA: '⬇', TRANSFERENCIA: '🚚', CONSUMO: '📉', DESCARTE: '🗑', AJUSTE: '✏️' };

export default function Estoque() {
  const { tem } = useAuth();
  const [aba, setAba] = useState<'saldos' | 'movimentos' | 'alertas'>('saldos');
  const [centroId, setCentroId] = useState('');
  const [modal, setModal] = useState<'entrada' | 'transferencia' | null>(null);

  const centros = useQuery({ queryKey: ['estoque', 'centros'], queryFn: () => api<Centro[]>('/estoque/centros') });
  const saldos = useQuery({ queryKey: ['estoque', 'saldos', centroId], queryFn: () => api<Saldo[]>(`/estoque/saldos${centroId ? `?centroId=${centroId}` : ''}`) });
  const movimentos = useQuery({ queryKey: ['estoque', 'movimentos'], enabled: aba === 'movimentos', queryFn: () => api<{ itens: Movimento[] }>('/estoque/movimentos') });
  const alertas = useQuery({ queryKey: ['estoque', 'alertas'], queryFn: () => api<Alertas>('/estoque/alertas') });
  const nAlertas = (alertas.data?.abaixoDoMinimo.length ?? 0) + (alertas.data?.lotesVencendo.length ?? 0);
  const noveta = isoLocal(somarDias(new Date(), 90));

  return (
    <>
      <Cabecalho grupo="SUPRIMENTOS" titulo="Estoque" sub="O consumo sai sozinho do veículo do técnico quando ele lança o produto na OS."
        acoes={tem('ADMIN', 'OPERADOR') && <>
          <button onClick={() => setModal('entrada')} className="btn btn-gh btn-md">⬇ Entrada por NF</button>
          <button onClick={() => setModal('transferencia')} className="btn btn-pri btn-md">🚚 Abastecer veículo</button>
        </>} />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Kpi titulo="Itens com saldo" valor={saldos.data?.length ?? '—'} rodape="produto × lote × local" />
        <Kpi titulo="Locais de estoque" valor={centros.data?.length ?? '—'} rodape="depósito + veículos" />
        <Kpi titulo="Alertas" valor={nAlertas} rodape={nAlertas ? 'exigem ação' : 'tudo em ordem'} destaque={nAlertas > 0} />
      </div>

      <div className="card overflow-hidden">
        <div className="flex overflow-x-auto border-b border-ink-200 px-2">
          {([['saldos', 'Saldos'], ['movimentos', 'Movimentações'], ['alertas', `Alertas${nAlertas ? ` (${nAlertas})` : ''}`]] as const).map(([k, n]) => (
            <button key={k} onClick={() => setAba(k)} className={`whitespace-nowrap border-b-[2.5px] px-4 py-3 text-sm font-bold ${aba === k ? 'border-brand-500 text-ink-900' : 'border-transparent text-ink-500'}`}>{n}</button>
          ))}
        </div>

        {aba === 'saldos' && (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 p-4">
              <span className="text-xs font-bold text-ink-500">Local:</span>
              <button onClick={() => setCentroId('')} className={`btn btn-sm ${!centroId ? 'btn-dark' : 'btn-gh'}`}>Todos</button>
              {centros.data?.map((c) => <button key={c.id} onClick={() => setCentroId(c.id)} className={`btn btn-sm ${centroId === c.id ? 'btn-dark' : 'btn-gh'}`}>{c.nome}</button>)}
            </div>
            {saldos.isLoading ? <Carregando /> : !saldos.data?.length ? <div className="p-4"><Vazio icone="📦" texto="Sem saldo neste local." /></div> : (
              <div className="overflow-x-auto">
                <table className="tb">
                  <thead><tr><th>Local</th><th>Produto</th><th>Lote</th><th>Validade</th><th className="text-right">Saldo</th></tr></thead>
                  <tbody>{saldos.data.map((s) => {
                    const vencendo = s.lote.validade && s.lote.validade.slice(0, 10) < noveta;
                    return (
                      <tr key={s.id}>
                        <td><Chip ativo={s.centro.tipo === 'DEPOSITO'}>{s.centro.nome}</Chip></td>
                        <td className="font-semibold text-ink-900">{s.produto.nome}{s.produto.exigeQR && <span className="ml-1.5 rounded bg-ink-900 px-1 text-[9px] text-brand-500">QR</span>}</td>
                        <td className="font-mono text-xs">{s.lote.codigo}</td>
                        <td className="num text-xs">{data(s.lote.validade)}{vencendo && <span className="ml-1.5 font-bold text-brand-700">vence em breve</span>}</td>
                        <td className="num text-right font-bold">{qtd(s.quantidade)} {s.produto.unidade}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            )}
          </>
        )}

        {aba === 'movimentos' && (movimentos.isLoading ? <Carregando /> : (
          <div className="overflow-x-auto">
            <table className="tb">
              <thead><tr><th>Quando</th><th>Tipo</th><th>Produto</th><th>Lote</th><th className="text-right">Qtd</th><th>De → Para</th><th>Documento / OS</th><th>Por</th></tr></thead>
              <tbody>{movimentos.data?.itens.map((m) => (
                <tr key={m.id}>
                  <td className="num whitespace-nowrap text-xs">{dataHora(m.criadoEm)}</td>
                  <td><Chip ativo={m.tipo === 'ENTRADA'}>{ICONE[m.tipo]} {m.tipo.toLowerCase()}</Chip></td>
                  <td className="font-semibold text-ink-900">{m.produto.nome}</td>
                  <td className="font-mono text-xs">{m.lote?.codigo ?? '—'}</td>
                  <td className="num text-right font-bold">{qtd(m.quantidade)} {m.produto.unidade}</td>
                  <td className="text-xs text-ink-500">{m.origem?.nome ?? '—'} → {m.destino?.nome ?? '—'}</td>
                  <td className="text-xs">{m.ordem ? <Link to={`/os/${m.ordem.id}`} className="font-mono underline">OS #{m.ordem.numero}</Link> : m.documento ?? m.observacao ?? '—'}</td>
                  <td className="text-xs text-ink-500">{m.usuario ? nomeCurto(m.usuario.nome) : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ))}

        {aba === 'alertas' && (
          <div className="space-y-2 p-4">
            {nAlertas === 0 && <Vazio icone="✅" texto="Nenhum alerta de estoque." />}
            {alertas.data?.abaixoDoMinimo.map((a) => (
              <div key={a.produtoId} className="flex items-center gap-3 rounded-xl border border-ink-200 p-3.5">
                <span className="h-2 w-2 rounded-full bg-brand-500" />
                <div className="flex-1"><div className="text-sm font-bold text-ink-900">{a.nome}</div><div className="text-xs text-ink-500">Abaixo do mínimo: saldo {qtd(a.saldo)}, mínimo {qtd(a.minimo)}</div></div>
              </div>
            ))}
            {alertas.data?.lotesVencendo.map((l) => (
              <div key={l.loteId} className="flex items-center gap-3 rounded-xl border border-ink-200 p-3.5">
                <span className={`h-2 w-2 rounded-full ${l.vencido ? 'bg-ink-900' : 'bg-brand-500'}`} />
                <div className="flex-1"><div className="text-sm font-bold text-ink-900">{l.produto} · lote {l.codigo}</div><div className="text-xs text-ink-500">{l.vencido ? 'VENCIDO' : 'Vence'} em {data(l.validade)} — priorize o uso ou descarte</div></div>
              </div>
            ))}
          </div>
        )}
      </div>

      {modal && <MovimentoModal tipo={modal} centros={centros.data ?? []} saldos={saldos.data ?? []} aoFechar={() => setModal(null)} />}
    </>
  );
}

function MovimentoModal({ tipo, centros, saldos, aoFechar }: { tipo: 'entrada' | 'transferencia'; centros: Centro[]; saldos: Saldo[]; aoFechar: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const produtos = useQuery({ queryKey: ['catalogo', 'produtos'], queryFn: () => api<Produto[]>('/catalogo/produtos') });
  const deposito = centros.find((c) => c.tipo === 'DEPOSITO');
  const [f, setF] = useState({
    produtoId: '', codigoLote: '', validade: isoLocal(somarDias(new Date(), 730)), notaFiscal: '', quantidade: '',
    destinoId: tipo === 'entrada' ? deposito?.id ?? '' : '', saldoId: '',
  });
  const saldo = saldos.find((s) => s.id === f.saldoId);
  const centesimos = Math.round(Number(f.quantidade.replace(',', '.')) * 100);

  const salvar = useMutation({
    mutationFn: () => tipo === 'entrada'
      ? api('/estoque/entradas', { metodo: 'POST', corpo: { produtoId: f.produtoId, codigoLote: f.codigoLote, validade: new Date(`${f.validade}T12:00:00`).toISOString(), notaFiscal: f.notaFiscal, quantidade: centesimos, destinoId: f.destinoId } })
      : api('/estoque/transferencias', { metodo: 'POST', corpo: { produtoId: saldo!.produtoId, loteId: saldo!.loteId, origemId: saldo!.centroId, destinoId: f.destinoId, quantidade: centesimos } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['estoque'] }); toast(tipo === 'entrada' ? 'Entrada registrada' : 'Transferência registrada'); aoFechar(); },
  });

  return (
    <Modal aberto aoFechar={aoFechar} grupo="Estoque" titulo={tipo === 'entrada' ? 'Entrada por nota fiscal' : 'Abastecer veículo'} largura="max-w-lg"
      rodape={<button disabled={!(centesimos > 0) || salvar.isPending} onClick={() => salvar.mutate()} className="btn btn-pri btn-lg w-full">{tipo === 'entrada' ? 'Lançar entrada' : 'Transferir'}</button>}>
      <div className="space-y-4">
        {tipo === 'entrada' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className="lbl">Produto *</label><select className="fld" value={f.produtoId} onChange={(e) => setF({ ...f, produtoId: e.target.value })}><option value="">—</option>{produtos.data?.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></div>
            <div><label className="lbl">Nota fiscal *</label><input className="fld" value={f.notaFiscal} onChange={(e) => setF({ ...f, notaFiscal: e.target.value })} /></div>
            <div><label className="lbl">Lote *</label><input className="fld" value={f.codigoLote} onChange={(e) => setF({ ...f, codigoLote: e.target.value })} /></div>
            <div><label className="lbl">Validade *</label><input type="date" className="fld" value={f.validade} onChange={(e) => setF({ ...f, validade: e.target.value })} /></div>
            <div><label className="lbl">Quantidade *</label><input className="fld num" inputMode="decimal" value={f.quantidade} onChange={(e) => setF({ ...f, quantidade: e.target.value })} /></div>
            <div className="sm:col-span-2"><label className="lbl">Destino</label><select className="fld" value={f.destinoId} onChange={(e) => setF({ ...f, destinoId: e.target.value })}>{centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></div>
            <p className="text-xs text-ink-400 sm:col-span-2">O lote novo recebe automaticamente o código da etiqueta QR.</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div><label className="lbl">Item de origem *</label><select className="fld" value={f.saldoId} onChange={(e) => setF({ ...f, saldoId: e.target.value })}><option value="">—</option>
              {saldos.map((s) => <option key={s.id} value={s.id}>{s.produto.nome} · lote {s.lote.codigo} · {s.centro.nome} (saldo {qtd(s.quantidade)})</option>)}</select></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="lbl">Quantidade *</label><input className="fld num" inputMode="decimal" value={f.quantidade} onChange={(e) => setF({ ...f, quantidade: e.target.value })} /></div>
              <div><label className="lbl">Para *</label><select className="fld" value={f.destinoId} onChange={(e) => setF({ ...f, destinoId: e.target.value })}><option value="">—</option>{centros.filter((c) => c.id !== saldo?.centroId).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></div>
            </div>
          </div>
        )}
        {salvar.error && <CaixaErro erro={salvar.error} />}
      </div>
    </Modal>
  );
}
