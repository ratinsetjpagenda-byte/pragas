import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Confirmacao, EstadoParcela, StatusOS } from '../lib/tipos';
import { ErroApi } from '../lib/api';

// ─── Selos de estado ─────────────────────────────────────────
// Paleta restrita: preto = concluído/ok, amarelo = ação ou andamento, cinza = neutro.
const STATUS: Record<StatusOS, [string, string, string]> = {
  AGENDADO: ['Agendado', '○', 'bg-ink-100 text-ink-600 ring-1 ring-inset ring-ink-200'],
  EM_ANDAMENTO: ['Em andamento', '●', 'bg-brand-500 text-ink-900'],
  CONCLUIDO: ['Concluído', '✓', 'bg-ink-900 text-white'],
  NAO_EXECUTADO: ['Não executado', '!', 'bg-white text-ink-700 ring-2 ring-inset ring-brand-500'],
  CANCELADO: ['Cancelado', '×', 'bg-white text-ink-400 ring-1 ring-inset ring-ink-300 line-through'],
};
export function SeloStatus({ s }: { s: StatusOS }) {
  const [txt, ic, cls] = STATUS[s];
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${cls}`}>{ic} {txt}</span>;
}

const PARCELA: Record<EstadoParcela, [string, string]> = {
  A_VENCER: ['A vencer', 'bg-ink-100 text-ink-600 ring-1 ring-inset ring-ink-200'],
  PAGO: ['Pago', 'bg-ink-900 text-white'],
  EM_ATRASO: ['Em atraso', 'bg-brand-500 text-ink-900'],
  CANCELADO: ['Cancelado', 'bg-white text-ink-400 ring-1 ring-inset ring-ink-300'],
  PREJUIZO: ['Prejuízo', 'bg-ink-700 text-white'],
  SEM_FATURAMENTO: ['Sem faturamento', 'bg-white text-ink-400 ring-1 ring-inset ring-ink-300'],
};
export function SeloParcela({ s }: { s: EstadoParcela }) {
  const [txt, cls] = PARCELA[s];
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold ${cls}`}>{txt}</span>;
}

const CONF: Record<Confirmacao, [string, string]> = {
  NAO_CONFIRMADO: ['⚠ não confirmado', 'text-brand-700'],
  CONFIRMADO_MANUAL: ['✓ confirmado', 'text-ink-400'],
  CONFIRMADO_EMAIL: ['✓ confirmado por e-mail', 'text-ink-400'],
};
export function SeloConfirmacao({ c }: { c: Confirmacao }) {
  const [txt, cls] = CONF[c];
  return <span className={`text-[11px] font-semibold ${cls}`}>{txt}</span>;
}

export function Chip({ children, ativo }: { children: ReactNode; ativo?: boolean }) {
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold ${ativo ? 'bg-ink-900 text-white' : 'bg-ink-100 text-ink-600'}`}>
      {children}
    </span>
  );
}

// ─── Estrutura de página ─────────────────────────────────────
export function Cabecalho({ grupo, titulo, sub, acoes }: { grupo: string; titulo: string; sub?: string; acoes?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="mb-1 flex items-center gap-2 text-[11px] font-bold tracking-[.16em] text-ink-400">
          <span className="h-0.5 w-6 rounded-full bg-brand-500" /> {grupo}
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink-900 lg:text-3xl">{titulo}</h1>
        {sub && <p className="mt-1 text-sm text-ink-500">{sub}</p>}
      </div>
      {acoes && <div className="flex flex-wrap gap-2">{acoes}</div>}
    </div>
  );
}

export function Kpi({ titulo, valor, rodape, destaque }: { titulo: string; valor: ReactNode; rodape?: string; destaque?: boolean }) {
  return (
    <div className={`relative overflow-hidden rounded-2xl border p-5 shadow-card ${destaque ? 'border-ink-900 bg-ink-900' : 'border-ink-200 bg-white'}`}>
      {destaque && <div className="absolute -right-8 -top-8 h-28 w-28 rounded-full bg-brand-500/20 blur-xl" />}
      <div className={`relative text-xs font-semibold ${destaque ? 'text-ink-300' : 'text-ink-500'}`}>{titulo}</div>
      <div className={`num relative mt-3 text-2xl font-extrabold tracking-tight lg:text-3xl ${destaque ? 'text-brand-500' : 'text-ink-900'}`}>{valor}</div>
      {rodape && <div className="relative mt-1 text-[11px] text-ink-400">{rodape}</div>}
    </div>
  );
}

export function Secao({ titulo, children, extra }: { titulo: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <section className="mb-6">
      <h3 className="mb-3 flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[.14em] text-ink-900">
        <span className="h-0.5 w-4 rounded-full bg-brand-500" /> {titulo}
        {extra && <span className="ml-auto font-normal normal-case tracking-normal">{extra}</span>}
      </h3>
      {children}
    </section>
  );
}

export function Campo({ rotulo, valor }: { rotulo: string; valor: ReactNode }) {
  return (
    <div>
      <div className="text-[10px] font-bold uppercase tracking-[.12em] text-ink-400">{rotulo}</div>
      <div className="mt-0.5 break-words font-semibold text-ink-800">{valor || '—'}</div>
    </div>
  );
}

export function Vazio({ icone, texto, acao }: { icone: string; texto: string; acao?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-ink-300 bg-white px-6 py-14 text-center">
      <div className="mb-3 text-4xl">{icone}</div>
      <div className="text-sm text-ink-500">{texto}</div>
      {acao && <div className="mt-4">{acao}</div>}
    </div>
  );
}

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-sm text-ink-400">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-ink-200 border-t-brand-500" /> {texto}
    </div>
  );
}

/** Erro vindo da API, com o id da requisição para o suporte localizar no log. */
export function CaixaErro({ erro }: { erro: unknown }) {
  const e = erro instanceof ErroApi ? erro : null;
  const detalhes = e?.detalhes as { pendencias?: string[]; conflitos?: { numero: number }[] } | { campo: string; mensagem: string }[] | undefined;
  return (
    <div className="rounded-xl border border-brand-300 bg-brand-50 p-4 text-sm text-ink-800">
      <div className="font-bold">{e?.message ?? 'Não foi possível carregar.'}</div>
      {Array.isArray(detalhes) && (
        <ul className="mt-2 list-inside list-disc space-y-0.5 text-xs">{detalhes.map((d) => <li key={d.campo}>{d.campo}: {d.mensagem}</li>)}</ul>
      )}
      {detalhes && !Array.isArray(detalhes) && detalhes.pendencias && (
        <ul className="mt-2 space-y-1 text-xs">{detalhes.pendencias.map((p) => <li key={p}>• {p}</li>)}</ul>
      )}
      {e?.requestId && <div className="mt-2 font-mono text-[10px] text-ink-400">código para o suporte: {e.requestId}</div>}
    </div>
  );
}

// ─── Modal ───────────────────────────────────────────────────
export function Modal({ aberto, aoFechar, titulo, grupo, children, rodape, largura = 'max-w-2xl' }: {
  aberto: boolean; aoFechar: () => void; titulo: string; grupo?: string;
  children: ReactNode; rodape?: ReactNode; largura?: string;
}) {
  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar();
    document.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
  }, [aberto, aoFechar]);

  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-ink-900/60 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className={`mx-auto overflow-hidden rounded-2xl bg-white shadow-pop ${largura}`} role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="relative overflow-hidden bg-ink-900 p-5 text-white">
          <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-brand-500/20 blur-2xl" />
          <div className="relative flex items-start justify-between gap-4">
            <div className="min-w-0">
              {grupo && <div className="text-xs text-ink-400">{grupo}</div>}
              <h2 className="text-xl font-extrabold tracking-tight">{titulo}</h2>
            </div>
            <button onClick={aoFechar} className="text-2xl leading-none text-ink-400 hover:text-white" aria-label="Fechar">×</button>
          </div>
        </div>
        <div className="max-h-[70vh] overflow-y-auto p-5">{children}</div>
        {rodape && <div className="flex flex-wrap gap-2 border-t border-ink-100 bg-ink-50 p-4">{rodape}</div>}
      </div>
    </div>
  );
}

// ─── Toast ───────────────────────────────────────────────────
type Toast = { id: number; texto: string; escuro?: boolean };
const ToastCtx = createContext<(texto: string, escuro?: boolean) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [itens, setItens] = useState<Toast[]>([]);
  const mostrar = useCallback((texto: string, escuro?: boolean) => {
    const id = Date.now() + Math.random();
    // Registrando vários pontos seguidos, as notificações se empilhavam por cima da lista.
    setItens((l) => [...l.slice(-1), { id, texto, escuro }]);
    setTimeout(() => setItens((l) => l.filter((t) => t.id !== id)), 2600);
  }, []);
  return (
    <ToastCtx.Provider value={mostrar}>
      {children}
      <div className="pointer-events-none fixed left-3 right-3 top-3 z-[60] space-y-2 sm:left-auto sm:right-5 sm:top-auto sm:bottom-5" aria-live="polite">
        {itens.map((t) => (
          <div key={t.id} className={`rounded-xl px-4 py-3 text-sm font-semibold shadow-pop sm:max-w-xs ${t.escuro ? 'bg-ink-900 text-white' : 'bg-brand-500 text-ink-900'}`}>{t.texto}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

export function Avatar({ nome, grande }: { nome: string; grande?: boolean }) {
  const ini = nome.split(/\s+/).filter((p) => p.length > 2).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  return (
    <span className={`inline-grid flex-shrink-0 place-items-center rounded-full bg-ink-100 font-extrabold text-ink-700 ${grande ? 'h-10 w-10 text-xs' : 'h-7 w-7 text-[10px]'}`}>{ini}</span>
  );
}

export function Marca({ pequena }: { pequena?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className={`grid place-items-center rounded-xl bg-brand-500 font-extrabold text-ink-900 ${pequena ? 'h-8 w-8 text-sm' : 'h-10 w-10 text-lg'}`}>R</div>
      <div>
        <div className="font-extrabold leading-none tracking-tight">RATINSET</div>
        {!pequena && <div className="mt-0.5 text-[10px] font-semibold tracking-[.18em] text-brand-500">CONTROLE DE PRAGAS</div>}
      </div>
    </div>
  );
}
