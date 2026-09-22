import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import type { EstadoParcela } from '../lib/tipos';
import { brl, data, documento, hora, isoLocal } from '../lib/formato';
import { Cabecalho, CaixaErro, Carregando, Chip, Kpi, SeloParcela, useToast, Vazio } from '../components/ui';

interface Parcela {
  id: string; numero: string; vencimento: string; valor: number; forma: string; estado: EstadoParcela; asaasId?: string | null;
  cliente: { id: string; nome: string }; ordem?: { id: string; numero: number } | null; contrato?: { numero: string } | null;
}
interface Resumo { estado: EstadoParcela; _count: number; _sum: { valor: number | null } }
interface Inadimplente { cliente: { id: string; nome: string; telefones: { numero: string }[] }; total: number; parcelas: number; maisAntiga: string }
interface EventoWebhook {
  id: string; evento: string; asaasId?: string | null; resultado: 'APLICADO' | 'SEM_CORRESPONDENCIA' | 'IGNORADO';
  detalhe?: string | null; recebidoEm: string;
  parcela?: { id: string; numero: string; valor: number; vencimento: string; estado: EstadoParcela; cliente: { id: string; nome: string }; ordem?: { id: string; numero: number } | null } | null;
}
interface Contador {
  mes: string; totalServicos: number; valorFaturado: number; valorRecebido: number;
  linhas: { os: number; executadoEm: string; tomador: string; documento: string; servico: string; valor: number; recebido: number; forma: string }[];
}

export default function Financeiro() {
  const qc = useQueryClient();
  const toast = useToast();
  const [aba, setAba] = useState<'parcelas' | 'inadimplencia' | 'contador' | 'webhook'>('parcelas');
  const [estado, setEstado] = useState<EstadoParcela | ''>('');
  const [mes, setMes] = useState(isoLocal(new Date()).slice(0, 7));

  const parcelas = useQuery({ queryKey: ['financeiro', 'parcelas', estado], queryFn: () => api<{ itens: Parcela[]; resumo: Resumo[] }>(`/financeiro/parcelas${estado ? `?estado=${estado}` : ''}`) });
  const inad = useQuery({ queryKey: ['financeiro', 'inad'], enabled: aba === 'inadimplencia', queryFn: () => api<Inadimplente[]>('/financeiro/inadimplentes') });
  const contador = useQuery({ queryKey: ['financeiro', 'contador', mes], enabled: aba === 'contador', queryFn: () => api<Contador>(`/financeiro/relatorio-contador?mes=${mes}`) });
  const eventos = useQuery({ queryKey: ['financeiro', 'webhook'], enabled: aba === 'webhook', refetchInterval: aba === 'webhook' ? 30_000 : false, queryFn: () => api<{ total: number; itens: EventoWebhook[] }>('/financeiro/webhooks') });

  const baixa = useMutation({
    mutationFn: (id: string) => api(`/financeiro/parcelas/${id}/baixa`, { metodo: 'POST', corpo: {} }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['financeiro'] }); qc.invalidateQueries({ queryKey: ['painel'] }); toast('Baixa registrada (fica na auditoria)'); },
  });

  const soma = (e: EstadoParcela) => parcelas.data?.resumo.find((r) => r.estado === e)?._sum.valor ?? 0;

  /** Exporta o relatório do contador em CSV (abre direto no Excel). */
  function exportarCSV() {
    if (!contador.data) return;
    const cab = ['OS', 'Executado em', 'Tomador', 'CPF/CNPJ', 'Serviço', 'Valor', 'Recebido', 'Forma'];
    const linhas = contador.data.linhas.map((l) => [l.os, data(l.executadoEm), l.tomador, documento(l.documento), l.servico, (l.valor / 100).toFixed(2).replace('.', ','), (l.recebido / 100).toFixed(2).replace('.', ','), l.forma]);
    const csv = [cab, ...linhas].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `ratinset-contador-${mes}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <Cabecalho grupo="FINANCEIRO" titulo="Cobranças" sub="OS executada gera a parcela. O Asaas confirma o pagamento pelo webhook." />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Recebido" valor={brl(soma('PAGO'))} />
        <Kpi titulo="A vencer" valor={brl(soma('A_VENCER'))} />
        <Kpi titulo="Em atraso" valor={brl(soma('EM_ATRASO'))} destaque />
        <Kpi titulo="Cancelado" valor={brl(soma('CANCELADO'))} />
      </div>

      <div className="card overflow-hidden">
        <div className="flex overflow-x-auto border-b border-ink-200 px-2">
          {([['parcelas', 'Parcelas'], ['inadimplencia', 'Inadimplência'], ['contador', 'Relatório do contador'], ['webhook', 'Avisos do Asaas']] as const).map(([k, n]) => (
            <button key={k} onClick={() => setAba(k)} className={`whitespace-nowrap border-b-[2.5px] px-4 py-3 text-sm font-bold ${aba === k ? 'border-brand-500 text-ink-900' : 'border-transparent text-ink-500'}`}>{n}</button>
          ))}
        </div>

        {aba === 'parcelas' && (
          <>
            <div className="flex flex-wrap gap-2 border-b border-ink-100 p-4">
              {(['', 'A_VENCER', 'EM_ATRASO', 'PAGO', 'CANCELADO'] as const).map((e) => (
                <button key={e} onClick={() => setEstado(e)} className={`btn btn-sm ${estado === e ? 'btn-dark' : 'btn-gh'}`}>{e ? e.replace('_', ' ').toLowerCase() : 'todas'}</button>
              ))}
            </div>
            {parcelas.error && <div className="p-4"><CaixaErro erro={parcelas.error} /></div>}
            {parcelas.isLoading ? <Carregando /> : !parcelas.data?.itens.length ? <div className="p-4"><Vazio icone="💰" texto="Nenhuma parcela." /></div> : (
              <div className="overflow-x-auto">
                <table className="tb">
                  <thead><tr><th>Vencimento</th><th>Cliente</th><th>Origem</th><th>Parc.</th><th>Forma</th><th>Situação</th><th className="text-right">Valor</th><th /></tr></thead>
                  <tbody>{parcelas.data.itens.map((p) => (
                    <tr key={p.id}>
                      <td className="num">{data(p.vencimento)}</td>
                      <td className="font-semibold text-ink-800">{p.cliente.nome}</td>
                      <td>{p.ordem ? <Link to={`/os/${p.ordem.id}`} className="font-mono text-xs underline">OS #{p.ordem.numero}</Link> : p.contrato ? <Chip ativo>{p.contrato.numero}</Chip> : '—'}</td>
                      <td className="num text-xs">{p.numero}</td>
                      <td className="text-xs">{p.forma}</td>
                      <td><SeloParcela s={p.estado} /></td>
                      <td className="num text-right font-bold">{brl(p.valor)}</td>
                      <td>{['A_VENCER', 'EM_ATRASO'].includes(p.estado) && (
                        <button disabled={baixa.isPending} onClick={() => { if (confirm(`Dar baixa manual em ${brl(p.valor)} de ${p.cliente.nome}? A ação fica registrada na auditoria.`)) baixa.mutate(p.id); }} className="btn btn-gh btn-sm">Baixar</button>
                      )}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </>
        )}

        {aba === 'inadimplencia' && (inad.isLoading ? <Carregando /> : (
          <div className="space-y-3 p-4">
            {!inad.data?.length && <Vazio icone="🎉" texto="Nenhum cliente em atraso." />}
            {inad.data?.map((i) => {
              const dias = Math.floor((Date.now() - new Date(i.maisAntiga).getTime()) / 86_400_000);
              const tel = i.cliente.telefones[0]?.numero.replace(/\D/g, '');
              return (
                <div key={i.cliente.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-ink-200 p-4">
                  <div className="min-w-0 flex-1">
                    <Link to={`/clientes/${i.cliente.id}`} className="font-bold text-ink-900 hover:underline">{i.cliente.nome}</Link>
                    <div className="text-xs text-ink-500">{i.parcelas} parcela(s) · atraso de {dias} dias</div>
                  </div>
                  <div className="num text-xl font-extrabold text-ink-900">{brl(i.total)}</div>
                  {tel && <a href={`https://wa.me/55${tel}`} target="_blank" rel="noreferrer" className="btn btn-pri btn-sm">WhatsApp</a>}
                </div>
              );
            })}
          </div>
        ))}

        {aba === 'webhook' && (
          <div className="p-4">
            <p className="mb-4 text-xs text-ink-500">
              Tudo que o Asaas avisou sobre as cobranças, na ordem em que chegou. É aqui que se confere
              um pagamento contestado: se o aviso não está nesta lista, o Asaas não chegou a avisar.
            </p>
            {eventos.error && <div className="mb-4"><CaixaErro erro={eventos.error} /></div>}
            {eventos.isLoading ? <Carregando /> : !eventos.data?.itens.length ? (
              <Vazio icone="🔔" texto="Nenhum aviso recebido ainda." />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-ink-200">
                <table className="tb">
                  <thead><tr><th>Recebido</th><th>Evento</th><th>Cliente</th><th>Parcela</th><th>O que o sistema fez</th><th>Cobrança no Asaas</th></tr></thead>
                  <tbody>{eventos.data.itens.map((e) => (
                    <tr key={e.id}>
                      <td className="num whitespace-nowrap text-xs">{data(e.recebidoEm)} {hora(e.recebidoEm)}</td>
                      <td className="font-mono text-[11px]">{e.evento}</td>
                      <td className="font-semibold text-ink-800">
                        {e.parcela ? <Link to={`/clientes/${e.parcela.cliente.id}`} className="hover:underline">{e.parcela.cliente.nome}</Link> : '—'}
                      </td>
                      <td className="text-xs">
                        {e.parcela ? <>
                          {e.parcela.numero} · {brl(e.parcela.valor)}
                          {e.parcela.ordem && <> · <Link to={`/os/${e.parcela.ordem.id}`} className="font-mono underline">OS #{e.parcela.ordem.numero}</Link></>}
                        </> : '—'}
                      </td>
                      <td className="text-xs">
                        {e.resultado === 'APLICADO'
                          ? <Chip ativo>baixa feita</Chip>
                          : <Chip>{e.resultado === 'SEM_CORRESPONDENCIA' ? 'sem parcela' : 'sem efeito'}</Chip>}
                        {e.detalhe && <span className="ml-2 text-ink-500">{e.detalhe}</span>}
                      </td>
                      <td className="font-mono text-[11px] text-ink-400">{e.asaasId ?? '—'}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {aba === 'contador' && (
          <div className="p-4">
            <div className="mb-4 flex flex-wrap items-end gap-3">
              <div><label className="lbl">Mês</label><input type="month" className="fld" value={mes} onChange={(e) => setMes(e.target.value)} /></div>
              <button onClick={exportarCSV} disabled={!contador.data?.linhas.length} className="btn btn-dark btn-md">⬇ Exportar CSV</button>
              <p className="text-xs text-ink-400">A nota fiscal sai pelo contador: este relatório lista o que foi executado no mês.</p>
            </div>
            {contador.isLoading ? <Carregando /> : contador.data && (
              <>
                <div className="mb-4 grid grid-cols-3 gap-3">
                  <Kpi titulo="Serviços executados" valor={contador.data.totalServicos} />
                  <Kpi titulo="Faturado" valor={brl(contador.data.valorFaturado)} />
                  <Kpi titulo="Recebido" valor={brl(contador.data.valorRecebido)} />
                </div>
                {!contador.data.linhas.length ? <Vazio icone="🧾" texto="Nenhum serviço executado neste mês." /> : (
                  <div className="overflow-x-auto rounded-xl border border-ink-200">
                    <table className="tb">
                      <thead><tr><th>OS</th><th>Executado</th><th>Tomador</th><th>CPF/CNPJ</th><th>Serviço</th><th className="text-right">Valor</th></tr></thead>
                      <tbody>{contador.data.linhas.map((l) => (
                        <tr key={l.os}><td className="font-mono text-xs">#{l.os}</td><td className="num text-xs">{data(l.executadoEm)}</td><td className="font-semibold">{l.tomador}</td><td className="font-mono text-xs">{documento(l.documento)}</td><td className="text-xs">{l.servico}</td><td className="num text-right font-bold">{brl(l.valor)}</td></tr>
                      ))}</tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}
