import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { OSResumo, Paginado } from '../lib/tipos';
import { brl, cap1, hora, nomeCurto, pl } from '../lib/formato';
import { Avatar, Cabecalho, CaixaErro, Carregando, Kpi, SeloConfirmacao, SeloStatus, Vazio } from '../components/ui';

interface Painel {
  atendimentosHoje: number; concluidosHoje: number; faturadoHoje: number; aReceber: number;
  emAtraso: { valor: number; parcelas: number }; naoConfirmadasHoje: number;
}
interface Alertas {
  abaixoDoMinimo: { nome: string }[];
  lotesVencendo: { codigo: string; produto: string; vencido: boolean }[];
}

export default function Painel() {
  const { usuario } = useAuth();
  const navegar = useNavigate();
  const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
  const fim = new Date(); fim.setHours(23, 59, 59, 999);

  const painel = useQuery({ queryKey: ['painel'], queryFn: () => api<Painel>('/relatorios/painel'), refetchInterval: 60_000 });
  const hoje = useQuery({
    queryKey: ['os', 'hoje'],
    queryFn: () => api<Paginado<OSResumo>>(`/os?de=${inicio.toISOString()}&ate=${fim.toISOString()}&porPagina=200`),
    refetchInterval: 60_000, // o escritório vê o campo andar sem apertar F5
  });
  const alertas = useQuery({ queryKey: ['estoque', 'alertas'], queryFn: () => api<Alertas>('/estoque/alertas') });

  const dataExtenso = cap1(new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  const p = painel.data;
  const itens = hoje.data?.itens ?? [];

  // Equipe em campo, calculado das OS de hoje
  const porTecnico = new Map<string, { nome: string; total: number; feitas: number; atual?: string }>();
  for (const o of itens) {
    const t = porTecnico.get(o.tecnico.id) ?? { nome: o.tecnico.nome, total: 0, feitas: 0 };
    t.total++;
    if (o.status === 'CONCLUIDO') t.feitas++;
    if (o.status === 'EM_ANDAMENTO') t.atual = o.cliente.nome;
    porTecnico.set(o.tecnico.id, t);
  }

  const avisos: { texto: string; para: string; acao: string }[] = [];
  if (p?.naoConfirmadasHoje) avisos.push({ texto: `${pl(p.naoConfirmadasHoje, 'atendimento', 'atendimentos')} de hoje sem confirmação do cliente`, para: '/agenda', acao: 'Ver agenda' });
  if (p?.emAtraso.parcelas) avisos.push({ texto: `${pl(p.emAtraso.parcelas, 'parcela', 'parcelas')} em atraso — ${brl(p.emAtraso.valor)}`, para: '/financeiro', acao: 'Cobrar' });
  if (alertas.data?.abaixoDoMinimo.length) avisos.push({ texto: `${pl(alertas.data.abaixoDoMinimo.length, 'produto', 'produtos')} abaixo do estoque mínimo`, para: '/estoque', acao: 'Ver estoque' });
  if (alertas.data?.lotesVencendo.length) avisos.push({ texto: `${pl(alertas.data.lotesVencendo.length, 'lote vence', 'lotes vencem')} em até 90 dias`, para: '/estoque', acao: 'Ver lotes' });

  return (
    <>
      <Cabecalho grupo="OPERAÇÃO" titulo="Painel do dia" sub={dataExtenso}
        acoes={usuario?.papel !== 'RT' && <Link to="/agenda?novo=1" className="btn btn-pri btn-md">+ Novo agendamento</Link>} />

      {painel.error && <CaixaErro erro={painel.error} />}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi titulo="Atendimentos hoje" valor={p?.atendimentosHoje ?? '—'} rodape={p ? `${pl(p.concluidosHoje, 'concluído', 'concluídos')}` : undefined} />
        <Kpi titulo="Executados" valor={p ? `${p.concluidosHoje}/${p.atendimentosHoje}` : '—'}
          rodape={p?.atendimentosHoje ? `${Math.round((p.concluidosHoje / p.atendimentosHoje) * 100)}% do dia` : undefined} />
        <Kpi titulo="Faturado hoje" valor={p ? brl(p.faturadoHoje) : '—'} rodape="OS executadas" />
        <Kpi titulo="A receber" valor={p ? brl(p.aReceber) : '—'} rodape={p ? `${brl(p.emAtraso.valor)} em atraso` : undefined} destaque />
      </div>

      {avisos.length > 0 && (
        <div className="mb-6 grid gap-3 md:grid-cols-2">
          {avisos.map((a) => (
            <div key={a.texto} className="card flex items-center gap-3 p-4">
              <span className="h-2 w-2 flex-shrink-0 rounded-full bg-brand-500" />
              <span className="flex-1 text-sm font-medium text-ink-700">{a.texto}</span>
              <Link to={a.para} className="btn btn-gh btn-sm">{a.acao}</Link>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="card overflow-hidden lg:col-span-2">
          <div className="border-b border-ink-100 p-4"><h3 className="font-bold text-ink-900">Atendimentos de hoje</h3></div>
          {hoje.isLoading ? <Carregando /> : itens.length === 0 ? (
            <div className="p-4"><Vazio icone="📅" texto="Nenhum atendimento agendado para hoje." /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="tb">
                <thead><tr><th>Hora</th><th>Cliente</th><th>Serviço</th><th>Técnico</th><th>Status</th><th className="text-right">Valor</th></tr></thead>
                <tbody>
                  {itens.map((o) => (
                    <tr key={o.id} onClick={() => navegar(`/os/${o.id}`)} className="cursor-pointer">
                      <td className="num whitespace-nowrap font-extrabold text-ink-900">
                        {hora(o.dataAgendada)}<span className="block font-mono text-[10px] font-normal text-ink-400">#{o.numero}</span>
                      </td>
                      <td className="font-semibold text-ink-800">{o.cliente.nome}<span className="block"><SeloConfirmacao c={o.confirmacao} /></span></td>
                      <td className="text-ink-600">{o.tipoServico.nome}</td>
                      <td><span className="inline-flex items-center gap-2" title={o.tecnico.nome}><Avatar nome={o.tecnico.nome} /><span className="hidden text-xs text-ink-600 xl:inline">{nomeCurto(o.tecnico.nome)}</span></span></td>
                      <td><SeloStatus s={o.status} /></td>
                      <td className="num whitespace-nowrap text-right font-bold text-ink-900">{o.valor === undefined ? '—' : o.valor === 0 && o.contrato ? <span className="text-xs font-semibold text-ink-400">no contrato</span> : brl(o.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="border-b border-ink-100 p-4">
            <h3 className="font-bold text-ink-900">Equipe em campo</h3>
            <p className="mt-0.5 text-[11px] text-ink-400">Atualiza sozinho a cada minuto</p>
          </div>
          {[...porTecnico.values()].length === 0 ? <p className="p-4 text-sm text-ink-400">Ninguém em campo hoje.</p> : (
            <div className="divide-y divide-ink-100">
              {[...porTecnico.values()].map((t) => {
                const pct = t.total ? Math.round((t.feitas / t.total) * 100) : 0;
                return (
                  <div key={t.nome} className="p-3.5">
                    <div className="flex items-center gap-2.5">
                      <Avatar nome={t.nome} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-ink-900">{nomeCurto(t.nome)}</div>
                        <div className="truncate text-[11px] text-ink-400">{t.atual ? `em ${t.atual}` : `${t.feitas}/${t.total} concluídos`}</div>
                      </div>
                      <div className="num text-xs font-bold text-ink-900">{pct}%</div>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-100"><div className="h-full rounded-full bg-ink-900" style={{ width: `${pct}%` }} /></div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
