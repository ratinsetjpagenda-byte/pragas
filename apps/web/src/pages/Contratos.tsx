import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { brl, data, isoLocal } from '../lib/formato';
import { Cabecalho, CaixaErro, Carregando, Chip, Kpi, Modal, useToast, Vazio } from '../components/ui';

interface Contrato {
  id: string; numero: string; situacao: string; faturamento: 'POR_CONTRATO' | 'POR_SERVICO'; valorMensal: number;
  inicio: string; fim: string; renovacao?: string | null; assinado: boolean; docPendente: boolean;
  cliente: { id: string; nome: string }; gestor?: { nome: string } | null;
  plano: { id: string; frequencia: string; diaDoMes: number; previstas: number; executadas: number; tipoServico: { nome: string } }[];
}
interface Pessoa { id: string; nome: string; papel: string }

export default function Contratos() {
  const lista = useQuery({ queryKey: ['contratos'], queryFn: () => api<Contrato[]>('/contratos') });
  const [gerar, setGerar] = useState<Contrato | null>(null);

  const ativos = lista.data?.filter((c) => c.situacao === 'Ativo') ?? [];
  const recorrente = ativos.reduce((s, c) => s + c.valorMensal, 0);

  return (
    <>
      <Cabecalho grupo="COMERCIAL" titulo="Contratos" sub="O Plano de Ação de cada contrato gera os agendamentos do período." />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Kpi titulo="Contratos ativos" valor={ativos.length} />
        <Kpi titulo="Receita recorrente" valor={brl(recorrente)} rodape="por mês" destaque />
        <Kpi titulo="Assinatura pendente" valor={lista.data?.filter((c) => c.docPendente).length ?? 0} />
      </div>

      {lista.error && <CaixaErro erro={lista.error} />}
      {lista.isLoading ? <Carregando /> : !lista.data?.length ? <Vazio icone="📑" texto="Nenhum contrato cadastrado." /> : (
        <div className="space-y-4">
          {lista.data.map((c) => {
            const prev = c.plano.reduce((s, p) => s + p.previstas, 0);
            const exec = c.plano.reduce((s, p) => s + p.executadas, 0);
            const pct = prev ? Math.round((exec / prev) * 100) : 0;
            return (
              <div key={c.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-ink-400">{c.numero}</span>
                      <Chip ativo={c.situacao === 'Ativo'}>{c.situacao}</Chip>
                      {c.docPendente && <Chip>assinatura pendente</Chip>}
                    </div>
                    <Link to={`/clientes/${c.cliente.id}`} className="text-lg font-extrabold tracking-tight text-ink-900 hover:underline">{c.cliente.nome}</Link>
                    <div className="text-sm text-ink-500">{c.faturamento === 'POR_CONTRATO' ? 'Faturado pelo contrato' : 'Faturado por serviço'} · {data(c.inicio)} a {data(c.fim)}</div>
                  </div>
                  <div className="text-right">
                    <div className="num text-2xl font-extrabold text-ink-900">{brl(c.valorMensal)}</div>
                    <div className="text-[11px] text-ink-400">por mês</div>
                    {c.situacao === 'Ativo' && <button onClick={() => setGerar(c)} className="btn btn-pri btn-sm mt-2">⚙ Gerar agenda</button>}
                  </div>
                </div>
                <div className="mt-4 border-t border-ink-100 pt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-bold text-ink-700">Execução do Plano de Ação</span>
                    <span className="num text-ink-500">{exec} de {prev} · <b className="text-ink-900">{pct}%</b></span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-ink-100"><div className={`h-full rounded-full ${pct >= 80 ? 'bg-ink-900' : 'bg-brand-500'}`} style={{ width: `${pct}%` }} /></div>
                  <div className="mt-3 flex flex-wrap gap-1.5">{c.plano.map((p) => <Chip key={p.id}>{p.tipoServico.nome} · {p.frequencia} · dia {p.diaDoMes}</Chip>)}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {gerar && <GerarAgenda contrato={gerar} aoFechar={() => setGerar(null)} />}
    </>
  );
}

function GerarAgenda({ contrato, aoFechar }: { contrato: Contrato; aoFechar: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const proximoMes = new Date(); proximoMes.setMonth(proximoMes.getMonth() + 1);
  const [mes, setMes] = useState(isoLocal(proximoMes).slice(0, 7));
  const [tecnicoId, setTecnicoId] = useState('');
  const [hora, setHora] = useState('08:00');
  const equipe = useQuery({ queryKey: ['equipe', 'resumo'], queryFn: () => api<Pessoa[]>('/equipe/resumo') });

  const gerar = useMutation({
    mutationFn: () => api<{ criadas: { numero: number; servico: string }[]; puladas: string[] }>(`/contratos/${contrato.id}/gerar-agenda`, { metodo: 'POST', corpo: { mesReferencia: mes, tecnicoId, hora } }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['os'] }); qc.invalidateQueries({ queryKey: ['contratos'] }); toast(`${r.criadas.length} OS criadas`); },
  });

  return (
    <Modal aberto aoFechar={aoFechar} grupo={contrato.numero} titulo={`Gerar agenda — ${contrato.cliente.nome}`} largura="max-w-lg"
      rodape={<>
        <button disabled={!tecnicoId || gerar.isPending} onClick={() => gerar.mutate()} className="btn btn-pri btn-lg">Gerar agendamentos</button>
        <button onClick={aoFechar} className="btn btn-gh btn-md ml-auto">Fechar</button>
      </>}>
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <div><label className="lbl">Mês</label><input type="month" className="fld" value={mes} onChange={(e) => setMes(e.target.value)} /></div>
          <div><label className="lbl">Horário</label><input type="time" className="fld" value={hora} onChange={(e) => setHora(e.target.value)} /></div>
          <div><label className="lbl">Técnico</label><select className="fld" value={tecnicoId} onChange={(e) => setTecnicoId(e.target.value)}><option value="">—</option>
            {equipe.data?.filter((p) => p.papel === 'TECNICO').map((p) => <option key={p.id} value={p.id}>{p.nome.split(' ')[0]}</option>)}</select></div>
        </div>
        <p className="text-xs text-ink-400">Só gera os serviços cuja frequência cai neste mês. Rodar de novo não duplica.</p>
        {gerar.data && (
          <div className="rounded-xl bg-ink-50 p-4 text-sm">
            {gerar.data.criadas.map((c) => <div key={c.numero}>✓ OS #{c.numero} — {c.servico}</div>)}
            {gerar.data.puladas.map((p) => <div key={p} className="text-ink-400">– {p}</div>)}
          </div>
        )}
        {gerar.error && <CaixaErro erro={gerar.error} />}
      </div>
    </Modal>
  );
}
