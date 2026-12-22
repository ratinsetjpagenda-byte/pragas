import { useState, type DragEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, ErroApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { OSResumo, Paginado } from '../lib/tipos';
import { cap1, hora, isoLocal, nomeCurto, segundaDaSemana, somarDias } from '../lib/formato';
import { Avatar, Cabecalho, CaixaErro, Carregando, useToast } from '../components/ui';
import AgendarModal from '../components/AgendarModal';
import StatusBenu from '../components/StatusBenu';

type Modo = 'dia' | 'semana' | 'mes';
interface Pessoa { id: string; nome: string; papel: string }

const DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];

/** Card da agenda em 3 níveis de leitura: hora + status / cliente / serviço. */
function CardOS({ o, compacto, aoAbrir, arrastavel }: { o: OSResumo; compacto?: boolean; aoAbrir: () => void; arrastavel: boolean }) {
  const cor =
    o.status === 'CONCLUIDO' ? 'bg-ink-900 text-white border-ink-900'
    : o.status === 'EM_ANDAMENTO' ? 'bg-brand-500 text-ink-900 border-brand-600'
    : o.status === 'CANCELADO' || o.status === 'NAO_EXECUTADO' ? 'bg-white text-ink-400 border-ink-200 line-through'
    : 'bg-white text-ink-800 border-ink-200';
  // OS do Benu só muda no Benu: não dá para arrastar.
  const doBenu = o.origem === 'BENU';
  const podeArrastar = arrastavel && o.status === 'AGENDADO' && !doBenu;
  return (
    <div
      draggable={podeArrastar}
      onDragStart={(e) => { e.dataTransfer.setData('text/os', o.id); e.dataTransfer.effectAllowed = 'move'; }}
      onClick={aoAbrir}
      title={`${o.cliente.nome} — ${o.tipoServico.nome}
${o.endereco.logradouro}, ${o.endereco.numero} — ${o.endereco.bairro}`}
      className={`mb-1 rounded-lg border border-l-4 px-2 py-1.5 shadow-sm transition hover:shadow-card ${cor} ${podeArrastar ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}>
      <div className="flex items-center gap-1.5">
        <span className="num text-[11px] font-extrabold">{hora(o.dataAgendada)}</span>
        {o.confirmacao === 'NAO_CONFIRMADO' && o.status === 'AGENDADO' && <span className="text-[9px]" title="Não confirmado">⚠</span>}
        {o.contrato && <span className="text-[9px]" title={`Contrato ${o.contrato.numero}`}>📑</span>}
        {o.tipoServico.exigeQR && <span className="text-[9px] font-bold opacity-70" title="Pontos com QR">QR</span>}
        {doBenu && <span className="ml-auto rounded bg-ink-100 px-1 text-[9px] font-bold text-ink-500" title="Vem do Benu: remarcar e cancelar é no Benu">Benu</span>}
      </div>
      <div className="truncate text-[11px] font-bold leading-tight">{o.cliente.nome}</div>
      <div className="truncate text-[10px] leading-tight opacity-70">{o.endereco.logradouro}, {o.endereco.numero} — {o.endereco.bairro}</div>
      {!compacto && <div className="truncate text-[10px] leading-tight opacity-70">{o.tipoServico.nome}</div>}
    </div>
  );
}

export default function Agenda() {
  const { tem } = useAuth();
  const podeEditar = tem('ADMIN', 'OPERADOR');
  const navegar = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();

  const [modo, setModo] = useState<Modo>('semana');
  const [ref, setRef] = useState(() => new Date());
  const [filtroTec, setFiltroTec] = useState<string[]>([]);
  const [soNaoConf, setSoNaoConf] = useState(false);
  const [alvoDrop, setAlvoDrop] = useState<string | null>(null);
  const [novo, setNovo] = useState<{ data?: string; tecnicoId?: string } | null>(params.get('novo') ? {} : null);

  // Janela de datas conforme o modo
  let inicio: Date, fim: Date, dias: Date[];
  if (modo === 'dia') {
    inicio = new Date(ref); inicio.setHours(0, 0, 0, 0);
    fim = new Date(inicio); fim.setHours(23, 59, 59, 999);
    dias = [inicio];
  } else if (modo === 'semana') {
    inicio = segundaDaSemana(ref);
    fim = somarDias(inicio, 7); fim.setMilliseconds(-1);
    dias = Array.from({ length: 7 }, (_, i) => somarDias(inicio, i));
  } else {
    const primeiro = new Date(ref.getFullYear(), ref.getMonth(), 1);
    inicio = segundaDaSemana(primeiro);
    fim = somarDias(inicio, 42); fim.setMilliseconds(-1);
    dias = Array.from({ length: 42 }, (_, i) => somarDias(inicio, i));
  }

  const os = useQuery({
    queryKey: ['os', 'agenda', inicio.toISOString(), fim.toISOString()],
    queryFn: () => api<Paginado<OSResumo>>(`/os?de=${inicio.toISOString()}&ate=${fim.toISOString()}&porPagina=200`),
  });
  const equipe = useQuery({ queryKey: ['equipe', 'resumo'], queryFn: () => api<Pessoa[]>('/equipe/resumo') });
  const tecnicos = (equipe.data ?? []).filter((p) => p.papel === 'TECNICO' && (!filtroTec.length || filtroTec.includes(p.id)));

  const itens = (os.data?.itens ?? []).filter((o) => (!filtroTec.length || filtroTec.includes(o.tecnico.id)) && (!soNaoConf || o.confirmacao === 'NAO_CONFIRMADO'));
  const doDia = (d: Date, tecnicoId?: string) =>
    itens.filter((o) => isoLocal(new Date(o.dataAgendada)) === isoLocal(d) && (!tecnicoId || o.tecnico.id === tecnicoId));

  const reagendar = useMutation({
    mutationFn: (v: { id: string; dataAgendada: string; tecnicoId?: string }) =>
      api(`/os/${v.id}/reagendar`, { metodo: 'PATCH', corpo: { dataAgendada: v.dataAgendada, tecnicoId: v.tecnicoId } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['os'] }); toast('Reagendado. O cliente precisa reconfirmar.'); },
    onError: (e) => toast(e instanceof ErroApi ? e.message : 'Não foi possível reagendar.', true),
  });

  function soltar(e: DragEvent, dia: Date, tecnicoId?: string) {
    e.preventDefault();
    setAlvoDrop(null);
    const id = e.dataTransfer.getData('text/os');
    const o = itens.find((x) => x.id === id);
    if (!o) return;
    // Mantém o horário original, troca o dia (e o técnico, se soltou em outra coluna).
    const nova = new Date(dia);
    const antiga = new Date(o.dataAgendada);
    nova.setHours(antiga.getHours(), antiga.getMinutes(), 0, 0);
    reagendar.mutate({ id, dataAgendada: nova.toISOString(), tecnicoId: tecnicoId !== o.tecnico.id ? tecnicoId : undefined });
  }

  const alvo = (chave: string, dia: Date, tecnicoId?: string) => podeEditar ? {
    onDragOver: (e: DragEvent) => { e.preventDefault(); setAlvoDrop(chave); },
    onDragLeave: () => setAlvoDrop((a) => (a === chave ? null : a)),
    onDrop: (e: DragEvent) => soltar(e, dia, tecnicoId),
  } : {};

  const passo = modo === 'dia' ? 1 : modo === 'semana' ? 7 : 0;
  const mover = (n: number) => setRef((r) => (modo === 'mes' ? new Date(r.getFullYear(), r.getMonth() + n, 1) : somarDias(r, n * passo)));
  const rotulo = modo === 'dia'
    ? cap1(ref.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }))
    : modo === 'semana' ? `${inicio.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} a ${somarDias(inicio, 6).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`
    : cap1(ref.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }));
  const hojeIso = isoLocal(new Date());

  return (
    <>
      <Cabecalho grupo="OPERAÇÃO" titulo="Agenda" sub={podeEditar ? 'Arraste um atendimento para outro dia ou técnico para reagendar. As OS do Benu mudam no Benu.' : undefined}
        acoes={<>
          <div className="flex rounded-lg border border-ink-200 bg-white p-1">
            {(['dia', 'semana', 'mes'] as Modo[]).map((m) => (
              <button key={m} onClick={() => setModo(m)} className={`rounded-md px-3 py-1.5 text-xs font-bold ${modo === m ? 'bg-ink-900 text-white' : 'text-ink-500 hover:text-ink-900'}`}>
                {m === 'mes' ? 'Mês' : cap1(m)}
              </button>
            ))}
          </div>
          <button onClick={() => mover(-1)} className="btn btn-gh btn-sm" aria-label="Anterior">‹</button>
          <button onClick={() => setRef(new Date())} className="btn btn-gh btn-sm">Hoje</button>
          <button onClick={() => mover(1)} className="btn btn-gh btn-sm" aria-label="Próximo">›</button>
          <span className="hidden items-center px-2 text-sm font-bold text-ink-900 sm:flex">{rotulo}</span>
          {tem('ADMIN') && <StatusBenu />}
          {podeEditar && <button onClick={() => setNovo({})} className="btn btn-pri btn-md">+ Agendar</button>}
        </>} />

      <div className="flex items-start gap-5">
        {/* Filtros fixos na lateral — nunca num modal que cobre a agenda */}
        <aside className="card sticky top-6 hidden w-56 flex-shrink-0 p-4 xl:block">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[11px] font-extrabold uppercase tracking-[.14em] text-ink-900">Filtros</h3>
            <button onClick={() => { setFiltroTec([]); setSoNaoConf(false); }} className="text-[11px] font-semibold text-ink-400 hover:text-ink-900">limpar</button>
          </div>
          <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-ink-400">Técnico</div>
          {(equipe.data ?? []).filter((p) => p.papel === 'TECNICO').map((t) => {
            const on = filtroTec.includes(t.id);
            return (
              <button key={t.id} onClick={() => setFiltroTec((l) => (on ? l.filter((x) => x !== t.id) : [...l, t.id]))}
                className={`mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs ${on ? 'bg-ink-900 font-bold text-white' : 'text-ink-600 hover:bg-ink-50'}`}>
                <span className={`grid h-3.5 w-3.5 place-items-center rounded border-2 text-[9px] ${on ? 'border-brand-500 bg-brand-500 text-ink-900' : 'border-ink-300'}`}>{on ? '✓' : ''}</span>
                {nomeCurto(t.nome)}
              </button>
            );
          })}
          <div className="mt-3 border-t border-ink-100 pt-3">
            <button onClick={() => setSoNaoConf((v) => !v)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs ${soNaoConf ? 'bg-brand-500 font-bold text-ink-900' : 'text-ink-600 hover:bg-ink-50'}`}>
              ⚠ Só não confirmados
            </button>
          </div>
        </aside>

        <div className="card min-w-0 flex-1 overflow-hidden">
          {os.error && <div className="p-4"><CaixaErro erro={os.error} /></div>}
          {os.isLoading ? <Carregando /> : modo === 'mes' ? (
            <div>
              <div className="grid grid-cols-7 border-b border-ink-200 bg-ink-50">
                {DIAS.map((d) => <div key={d} className="p-2 text-center text-[10px] font-extrabold uppercase text-ink-400">{d}</div>)}
              </div>
              <div className="grid grid-cols-7">
                {dias.map((d) => {
                  const lista = doDia(d);
                  const fora = d.getMonth() !== ref.getMonth();
                  const chave = isoLocal(d);
                  return (
                    <div key={chave} {...alvo(chave, d)}
                      className={`min-h-[104px] border-l border-t border-ink-100 p-1.5 ${fora ? 'bg-ink-50/60' : ''} ${chave === hojeIso ? 'bg-brand-50' : ''} ${alvoDrop === chave ? 'ring-2 ring-inset ring-brand-500' : ''}`}>
                      <button onClick={() => { setRef(d); setModo('dia'); }} className="mb-1 flex w-full items-center justify-between">
                        <span className={`num text-xs font-extrabold ${fora ? 'text-ink-300' : 'text-ink-700'}`}>{d.getDate()}</span>
                        {lista.length > 0 && <span className="rounded bg-ink-900 px-1.5 text-[9px] font-bold text-white">{lista.length}</span>}
                      </button>
                      {lista.slice(0, 3).map((o) => <CardOS key={o.id} o={o} compacto arrastavel={podeEditar} aoAbrir={() => navegar(`/os/${o.id}`)} />)}
                      {lista.length > 3 && <div className="text-center text-[9px] font-bold text-ink-400">+{lista.length - 3}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[720px]">
                <div className="grid border-b border-ink-200 bg-ink-50" style={{ gridTemplateColumns: `64px repeat(${tecnicos.length}, minmax(0,1fr))` }}>
                  <div />
                  {tecnicos.map((t) => (
                    <div key={t.id} className="border-l border-ink-200 p-2 text-center">
                      <div className="flex justify-center"><Avatar nome={t.nome} /></div>
                      <div className="mt-1 truncate text-[10px] font-bold text-ink-900">{t.nome.split(' ')[0]}</div>
                    </div>
                  ))}
                </div>
                {dias.map((d) => {
                  const ehHoje = isoLocal(d) === hojeIso;
                  return (
                    <div key={isoLocal(d)} className="grid" style={{ gridTemplateColumns: `64px repeat(${tecnicos.length}, minmax(0,1fr))` }}>
                      <div className={`border-t border-dashed border-ink-200 px-1 py-2 text-center ${ehHoje ? 'bg-brand-50' : 'bg-ink-50'}`}>
                        <div className={`text-[9px] font-bold uppercase ${ehHoje ? 'text-brand-700' : 'text-ink-400'}`}>{DIAS[(d.getDay() + 6) % 7]}</div>
                        <div className="num text-base font-extrabold text-ink-700">{d.getDate()}</div>
                      </div>
                      {tecnicos.map((t) => {
                        const chave = `${isoLocal(d)}|${t.id}`;
                        return (
                          <div key={chave} {...alvo(chave, d, t.id)}
                            className={`min-h-[64px] border-l border-t border-dashed border-ink-100 p-1 ${ehHoje ? 'bg-brand-50/40' : ''} ${alvoDrop === chave ? 'bg-brand-500/20 ring-2 ring-inset ring-brand-500' : ''}`}>
                            {doDia(d, t.id).map((o) => <CardOS key={o.id} o={o} compacto={modo === 'semana'} arrastavel={podeEditar} aoAbrir={() => navegar(`/os/${o.id}`)} />)}
                            {podeEditar && (
                              <button onClick={() => setNovo({ data: isoLocal(d), tecnicoId: t.id })} className="w-full rounded py-0.5 text-[10px] text-ink-300 hover:bg-white hover:text-ink-900" aria-label="Agendar aqui">+</button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {novo && <AgendarModal aberto inicial={novo} aoFechar={() => { setNovo(null); if (params.get('novo')) setParams({}); }} />}
    </>
  );
}
