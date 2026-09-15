import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { data, dataHora, isoLocal, nomeCurto, qtd, somarDias } from '../lib/formato';
import { Cabecalho, CaixaErro, Carregando, Chip, Vazio } from '../components/ui';

interface Presenca {
  numero: number; dataAgendada: string; checkinEm: string; checkoutEm?: string | null;
  cliente: { nome: string }; tecnico: { nome: string };
  atrasoMin: number; emCampoMin: number | null; leiturasQR: number; leiturasDigitadas: number; maiorDistanciaM: number | null; semCoordenadas: boolean;
}
interface Garantia { id: string; numero: number; venceEm: string; diasRestantes: number; garantiaMeses: number; cliente: { id: string; nome: string }; tipoServico: { nome: string } }
interface UsoLote {
  id: string; quantidade: number; qrLidoEm?: string | null; qrDistanciaM?: number | null;
  produto: { nome: string; unidade: string; exigeQR: boolean }; lote: { codigo: string };
  ordem: { numero: number; checkoutEm?: string | null; cliente: { nome: string }; tecnico: { nome: string } };
}

export default function Relatorios() {
  const [aba, setAba] = useState<'presenca' | 'lotes' | 'garantias'>('presenca');
  const [de, setDe] = useState(isoLocal(somarDias(new Date(), -30)));
  const [ate, setAte] = useState(isoLocal(new Date()));
  const periodo = `de=${new Date(`${de}T00:00:00`).toISOString()}&ate=${new Date(`${ate}T23:59:59`).toISOString()}`;

  const presenca = useQuery({ queryKey: ['rel', 'presenca', periodo], enabled: aba === 'presenca', queryFn: () => api<Presenca[]>(`/relatorios/presenca?${periodo}`) });
  const lotes = useQuery({ queryKey: ['rel', 'lotes', periodo], enabled: aba === 'lotes', queryFn: () => api<UsoLote[]>(`/relatorios/uso-lotes?${periodo}`) });
  const garantias = useQuery({ queryKey: ['rel', 'garantias'], enabled: aba === 'garantias', queryFn: () => api<Garantia[]>('/relatorios/garantias?dias=60') });
  const atual = aba === 'presenca' ? presenca : aba === 'lotes' ? lotes : garantias;

  return (
    <>
      <Cabecalho grupo="GESTÃO" titulo="Relatórios" />
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-200 px-2">
          {([['presenca', 'Presença em campo'], ['lotes', 'Rastreabilidade de lotes'], ['garantias', 'Garantias vencendo']] as const).map(([k, n]) => (
            <button key={k} onClick={() => setAba(k)} className={`whitespace-nowrap border-b-[2.5px] px-4 py-3 text-sm font-bold ${aba === k ? 'border-brand-500 text-ink-900' : 'border-transparent text-ink-500'}`}>{n}</button>
          ))}
          {aba !== 'garantias' && (
            <div className="ml-auto flex items-center gap-2 p-2">
              <input type="date" className="fld !py-1.5 !text-xs" value={de} onChange={(e) => setDe(e.target.value)} aria-label="De" />
              <span className="text-xs text-ink-400">a</span>
              <input type="date" className="fld !py-1.5 !text-xs" value={ate} onChange={(e) => setAte(e.target.value)} aria-label="Até" />
            </div>
          )}
        </div>

        {atual.error && <div className="p-4"><CaixaErro erro={atual.error} /></div>}
        {atual.isLoading ? <Carregando /> : (
          <>
            {aba === 'presenca' && (
              !presenca.data?.length ? <div className="p-4"><Vazio icone="📍" texto="Nenhum check-in no período." /></div> : (
                <>
                  <p className="border-b border-ink-100 bg-ink-50 px-4 py-2.5 text-xs text-ink-500">Horário agendado × check-in real, e a que distância do endereço o técnico estava nas leituras de QR. É o relatório que comprova a ida.</p>
                  <div className="overflow-x-auto">
                    <table className="tb">
                      <thead><tr><th>OS</th><th>Cliente</th><th>Técnico</th><th>Agendado</th><th>Check-in</th><th>Pontualidade</th><th>Em campo</th><th>Leituras QR</th><th>Digitadas</th><th>Maior distância</th></tr></thead>
                      <tbody>{presenca.data.map((p) => (
                        <tr key={p.numero}>
                          <td className="font-mono text-xs">#{p.numero}</td>
                          <td className="font-semibold">{p.cliente.nome}</td>
                          <td className="text-xs">{nomeCurto(p.tecnico.nome)}</td>
                          <td className="num text-xs">{dataHora(p.dataAgendada)}</td>
                          <td className="num text-xs">{dataHora(p.checkinEm)}</td>
                          <td>{p.atrasoMin <= 10 ? <Chip ativo>no horário</Chip> : <Chip>{p.atrasoMin} min atraso</Chip>}</td>
                          <td className="num text-xs">{p.emCampoMin != null ? `${Math.floor(p.emCampoMin / 60)}h${String(p.emCampoMin % 60).padStart(2, '0')}` : '—'}</td>
                          <td className="num text-center font-bold">{p.leiturasQR}</td>
                          <td className="num text-center">{p.leiturasDigitadas > 0 ? <Chip>{p.leiturasDigitadas} digitada{p.leiturasDigitadas > 1 ? 's' : ''}</Chip> : <span className="text-ink-300">—</span>}</td>
                          <td className="num text-xs">{p.semCoordenadas ? <span className="font-semibold text-brand-900">endereço sem localização</span> : p.maiorDistanciaM != null ? `${p.maiorDistanciaM} m` : '—'}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                </>
              )
            )}

            {aba === 'lotes' && (
              !lotes.data?.length ? <div className="p-4"><Vazio icone="🧪" texto="Nenhuma aplicação no período." /></div> : (
                <div className="overflow-x-auto">
                  <table className="tb">
                    <thead><tr><th>Produto</th><th>Lote</th><th>Qtd.</th><th>Cliente</th><th>OS</th><th>Técnico</th><th>Comprovação</th></tr></thead>
                    <tbody>{lotes.data.map((l) => (
                      <tr key={l.id}>
                        <td className="font-semibold">{l.produto.nome}</td>
                        <td className="font-mono text-xs">{l.lote.codigo}</td>
                        <td className="num font-bold">{qtd(l.quantidade)} {l.produto.unidade}</td>
                        <td>{l.ordem.cliente.nome}</td>
                        <td className="font-mono text-xs">#{l.ordem.numero}</td>
                        <td className="text-xs">{nomeCurto(l.ordem.tecnico.nome)}</td>
                        <td className="text-xs">{l.qrLidoEm ? `✓ QR · ${l.qrDistanciaM ?? '?'} m` : l.produto.exigeQR ? <Chip>sem QR</Chip> : 'não exige'}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )
            )}

            {aba === 'garantias' && (
              !garantias.data?.length ? <div className="p-4"><Vazio icone="🛡️" texto="Nenhuma garantia vencendo nos próximos 60 dias." /></div> : (
                <div className="overflow-x-auto">
                  <table className="tb">
                    <thead><tr><th>Cliente</th><th>Serviço</th><th>OS</th><th>Garantia</th><th>Vence em</th><th>Situação</th></tr></thead>
                    <tbody>{garantias.data.map((g) => (
                      <tr key={g.id}>
                        <td><Link to={`/clientes/${g.cliente.id}`} className="font-semibold hover:underline">{g.cliente.nome}</Link></td>
                        <td>{g.tipoServico.nome}</td>
                        <td className="font-mono text-xs">#{g.numero}</td>
                        <td className="text-xs">{g.garantiaMeses} {g.garantiaMeses === 1 ? 'mês' : 'meses'}</td>
                        <td className="num">{data(g.venceEm)}</td>
                        <td>{g.diasRestantes < 0 ? <Chip>vencida há {-g.diasRestantes}d</Chip> : <Chip ativo>faltam {g.diasRestantes}d</Chip>}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )
            )}
          </>
        )}
      </div>
    </>
  );
}
