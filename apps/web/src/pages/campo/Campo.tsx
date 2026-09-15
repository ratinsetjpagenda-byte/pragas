import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import type { OSResumo, Paginado } from '../../lib/tipos';
import { hora, isoLocal, nomeCurto, qtd, somarDias } from '../../lib/formato';
import { Carregando, CaixaErro, Marca, SeloStatus } from '../../components/ui';
import TrocarSenha from '../../components/TrocarSenha';

interface Veiculo {
  centro: { nome: string } | null;
  itens: { id: string; quantidade: number; produto: { nome: string; unidade: string; exigeQR: boolean }; lote: { codigo: string } }[];
}

export default function Campo() {
  const { usuario, sair } = useAuth();
  const navegar = useNavigate();
  const [aba, setAba] = useState<'hoje' | 'semana' | 'estoque'>('hoje');
  const [senha, setSenha] = useState(false);

  const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
  const fimSemana = somarDias(inicio, 7);
  const os = useQuery({
    queryKey: ['campo', 'os', isoLocal(inicio)],
    queryFn: () => api<Paginado<OSResumo>>(`/os?de=${inicio.toISOString()}&ate=${fimSemana.toISOString()}&porPagina=200`),
    refetchInterval: 60_000, // OS nova agendada pelo escritório aparece sozinha
  });
  const veiculo = useQuery({
    queryKey: ['campo', 'veiculo'], enabled: aba === 'estoque' && usuario?.papel === 'TECNICO',
    queryFn: () => api<Veiculo>('/estoque/meu-veiculo'),
  });

  const hojeIso = isoLocal(new Date());
  const doDia = (os.data?.itens ?? []).filter((o) => isoLocal(new Date(o.dataAgendada)) === hojeIso);
  const feitas = doDia.filter((o) => o.status === 'CONCLUIDO').length;
  const proxima = doDia.find((o) => o.status === 'EM_ANDAMENTO') ?? doDia.find((o) => o.status === 'AGENDADO');
  const h = new Date().getHours();

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col bg-ink-50">
      <header className="relative overflow-hidden bg-ink-900 px-5 pb-7 pt-5 text-white" style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))' }}>
        <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-brand-500/20 blur-2xl" />
        <div className="relative flex items-center justify-between">
          <Marca pequena />
          <div className="flex gap-2">
            {usuario?.papel !== 'TECNICO' && <Link to="/" className="rounded-lg bg-white/10 px-3 py-1.5 text-xs">Escritório</Link>}
            <button onClick={() => setSenha(true)} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs" aria-label="Trocar senha">🔑</button>
            <button onClick={async () => { await sair(); navegar('/entrar'); }} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs">Sair</button>
          </div>
        </div>
        <div className="relative mt-5">
          <div className="text-xs text-ink-400">{h < 12 ? 'Bom dia,' : h < 18 ? 'Boa tarde,' : 'Boa noite,'}</div>
          <div className="text-2xl font-extrabold tracking-tight">{nomeCurto(usuario?.nome)}</div>
        </div>
      </header>

      <main className="relative -mt-3 flex-1 rounded-t-2xl bg-ink-50 p-4 pb-24">
        {os.error && <CaixaErro erro={os.error} />}
        {os.isLoading ? <Carregando /> : aba === 'hoje' ? (
          <>
            {proxima && (
              <Link to={`/campo/os/${proxima.id}`} className="mb-4 block rounded-xl bg-brand-500 p-4 text-ink-900 shadow-card">
                <div className="text-sm font-extrabold">{proxima.status === 'EM_ANDAMENTO' ? '▶ Em andamento' : 'Próximo atendimento'}</div>
                <div className="truncate text-sm">{hora(proxima.dataAgendada)} · {proxima.cliente.nome}</div>
              </Link>
            )}
            <h2 className="text-lg font-extrabold tracking-tight text-ink-900">Minhas OS de hoje</h2>
            <p className="text-sm text-ink-500">{feitas} de {doDia.length} concluídas</p>
            <div className="my-3 h-2 overflow-hidden rounded-full bg-ink-200">
              <div className="h-full rounded-full bg-ink-900 transition-all" style={{ width: `${doDia.length ? (feitas / doDia.length) * 100 : 0}%` }} />
            </div>
            <div className="space-y-3">
              {doDia.length === 0 && <p className="py-10 text-center text-sm text-ink-400">Nenhum atendimento hoje.</p>}
              {doDia.map((o) => {
                const concl = o.status === 'CONCLUIDO';
                return (
                  <Link key={o.id} to={`/campo/os/${o.id}`}
                    className={`block rounded-2xl border-2 p-4 shadow-card transition active:scale-[.98] ${concl ? 'border-ink-900 bg-ink-900 text-white' : o.status === 'EM_ANDAMENTO' ? 'border-brand-500 bg-white' : 'border-ink-200 bg-white'}`}>
                    <div className="mb-2 flex items-start justify-between">
                      <span className="num text-2xl font-extrabold tracking-tight">{hora(o.dataAgendada)}</span>
                      <SeloStatus s={o.status} />
                    </div>
                    <div className="text-base font-bold leading-tight">{o.cliente.nome}</div>
                    <div className={`mt-1 text-sm ${concl ? 'text-ink-300' : 'text-ink-500'}`}>{o.tipoServico.nome}{o.tipoServico.exigeQR ? ' · pontos com QR' : ''}</div>
                    <div className={`mt-1.5 text-sm ${concl ? 'text-ink-300' : 'text-ink-500'}`}>📍 {o.endereco.logradouro}, {o.endereco.numero} — {o.endereco.bairro}</div>
                  </Link>
                );
              })}
            </div>
          </>
        ) : aba === 'semana' ? (
          <>
            <h2 className="mb-3 text-lg font-extrabold tracking-tight text-ink-900">Próximos dias</h2>
            {Array.from({ length: 7 }, (_, i) => somarDias(inicio, i)).map((d) => {
              const lista = (os.data?.itens ?? []).filter((o) => isoLocal(new Date(o.dataAgendada)) === isoLocal(d));
              return (
                <div key={isoLocal(d)} className={`mb-3 rounded-xl border bg-white p-3 ${isoLocal(d) === hojeIso ? 'border-brand-500' : 'border-ink-200'}`}>
                  <div className="mb-1 flex items-center gap-2 text-sm">
                    <span className="font-extrabold capitalize text-ink-900">{d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })}</span>
                    <span className="ml-auto text-xs text-ink-400">{lista.length} OS</span>
                  </div>
                  {lista.length ? lista.map((o) => (
                    <Link key={o.id} to={`/campo/os/${o.id}`} className="flex items-center gap-2 py-1.5 text-sm">
                      <span className="num w-11 font-extrabold">{hora(o.dataAgendada)}</span>
                      <span className="flex-1 truncate text-ink-700">{o.cliente.nome}</span>
                    </Link>
                  )) : <div className="text-xs text-ink-300">livre</div>}
                </div>
              );
            })}
          </>
        ) : (
          <>
            <h2 className="text-lg font-extrabold tracking-tight text-ink-900">Estoque do meu veículo</h2>
            <p className="mb-3 text-sm text-ink-500">O saldo cai sozinho a cada produto lançado numa OS.</p>
            {usuario?.papel !== 'TECNICO' ? <p className="text-sm text-ink-400">Disponível para técnicos.</p> : veiculo.isLoading ? <Carregando /> : (
              <div className="space-y-2">
                {!veiculo.data?.itens.length && <p className="py-8 text-center text-sm text-ink-400">Veículo sem produto. Peça abastecimento no depósito.</p>}
                {veiculo.data?.itens.map((i) => (
                  <div key={i.id} className="flex items-center gap-3 rounded-xl border border-ink-200 bg-white p-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-ink-900">{i.produto.nome}{i.produto.exigeQR && <span className="ml-1.5 rounded bg-ink-900 px-1 text-[9px] text-brand-500">QR</span>}</div>
                      <div className="text-[11px] text-ink-400">Lote {i.lote.codigo}</div>
                    </div>
                    <div className="num text-right font-extrabold text-ink-900">{qtd(i.quantidade)} <span className="text-xs font-normal text-ink-400">{i.produto.unidade}</span></div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {senha && <TrocarSenha aoFechar={() => setSenha(false)} />}
      <nav className="fixed bottom-0 left-1/2 grid w-full max-w-md -translate-x-1/2 grid-cols-3 border-t border-ink-200 bg-white" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {([['hoje', '📋', 'Hoje'], ['semana', '📅', 'Semana'], ['estoque', '📦', 'Estoque']] as const).map(([k, ic, n]) => (
          <button key={k} onClick={() => setAba(k)} className={`py-2.5 text-center ${aba === k ? 'text-ink-900' : 'text-ink-400'}`}>
            <div className="text-lg leading-none">{ic}</div>
            <div className="mt-0.5 text-[10px] font-bold">{n}</div>
          </button>
        ))}
      </nav>
    </div>
  );
}
