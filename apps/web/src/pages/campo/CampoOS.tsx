import { lazy, Suspense, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api, ErroApi } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import type { OSDetalhe, PontoQR, Produto } from '../../lib/tipos';
import { hora, qtd } from '../../lib/formato';
import { CaixaErro, Carregando, Modal, SeloStatus, useToast } from '../../components/ui';
import { pegarPosicao } from '../../lib/geo';
import PadAssinatura from '../../components/PadAssinatura';

// A biblioteca de QR pesa ~350 KB: só baixa quando o técnico toca em Escanear.
const QrLeitor = lazy(() => import('../../components/QrLeitor'));

const CONDICOES = ['Intacta', 'Consumo parcial', 'Consumo total', 'Violada', 'Ausente', 'Substituída'];
const ACOES = ['Nenhuma', 'Reposição de isca', 'Substituição da estação', 'Limpeza', 'Realocação'];

interface Veiculo { itens: { produtoId: string; loteId: string; quantidade: number }[] }

export default function CampoOS() {
  const { id } = useParams();
  const { usuario } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();

  const [gps, setGps] = useState(false);
  const [scanner, setScanner] = useState<null | { titulo: string; aoLer: (c: string, manual: boolean) => void }>(null);
  const [produtoAberto, setProdutoAberto] = useState(false);
  const [leitura, setLeitura] = useState<{ ponto?: PontoQR; codigo: string; manual: boolean } | null>(null);
  const [fechar, setFechar] = useState(false);
  const [naoExec, setNaoExec] = useState(false);

  const q = useQuery({ queryKey: ['os', id], queryFn: () => api<OSDetalhe>(`/os/${id}`) });
  const produtos = useQuery({ queryKey: ['catalogo', 'produtos'], queryFn: () => api<Produto[]>('/catalogo/produtos') });
  const veiculo = useQuery({
    queryKey: ['campo', 'veiculo'], enabled: usuario?.papel === 'TECNICO',
    queryFn: () => api<Veiculo>('/estoque/meu-veiculo'),
  });

  /** Toda ação de campo manda a posição do celular junto. */
  const acao = useMutation({
    mutationFn: async (v: { caminho: string; corpo?: Record<string, unknown>; comGps?: boolean }) => {
      let corpo = v.corpo ?? {};
      if (v.comGps) {
        setGps(true);
        corpo = { ...corpo, ...(await pegarPosicao()) };
        setGps(false);
      }
      return api<OSDetalhe>(`/os/${id}${v.caminho}`, { metodo: 'POST', corpo });
    },
    onSuccess: (os) => {
      qc.setQueryData(['os', id], os);
      qc.invalidateQueries({ queryKey: ['campo'] });
    },
    onError: (e) => {
      setGps(false);
      toast(e instanceof ErroApi ? e.message : 'Sem conexão. Tente de novo.', true);
    },
  });

  if (q.isLoading) return <Carregando />;
  if (q.error || !q.data) return <div className="p-4"><CaixaErro erro={q.error} /></div>;
  const o = q.data;
  const emAndamento = o.status === 'EM_ANDAMENTO';
  const contato = o.cliente.contatos.find((c) => c.paraOS) ?? o.cliente.contatos[0];
  const lidos = new Map(o.leituras.map((l) => [l.ponto.id, l]));
  const enderecoTexto = `${o.endereco.logradouro}, ${o.endereco.numero} - ${o.endereco.bairro}, ${o.endereco.cidade}`;

  return (
    <div className="mx-auto min-h-full max-w-md bg-ink-50 pb-10">
      <header className="bg-ink-900 px-4 pb-5 text-white" style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}>
        <Link to="/campo" className="text-sm text-ink-400">← Minhas OS</Link>
        <div className="mt-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="font-mono text-xs text-ink-400">OS #{o.numero} · {hora(o.dataAgendada)}</div>
            <h1 className="text-xl font-extrabold leading-tight tracking-tight">{o.cliente.nome}</h1>
            <div className="text-sm text-ink-300">{o.tipoServico.nome}</div>
          </div>
          <SeloStatus s={o.status} />
        </div>
      </header>

      <div className="space-y-4 p-4">
        {o.observacoes && <div className="rounded-xl bg-brand-500 p-3 text-sm text-ink-900"><b>Atenção:</b> {o.observacoes}</div>}

        <div className="card p-4">
          <div className="text-[10px] font-bold uppercase tracking-wider text-ink-400">Endereço</div>
          <div className="font-semibold text-ink-900">{enderecoTexto}</div>
          {contato && <div className="mt-2 text-sm text-ink-600">{contato.nome}{contato.cargo ? ` · ${contato.cargo}` : ''}</div>}
          <div className="mt-3 grid grid-cols-2 gap-2">
            {contato?.telefone && <a href={`tel:${contato.telefone}`} className="btn btn-gh btn-md">📞 Ligar</a>}
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(enderecoTexto)}`} target="_blank" rel="noreferrer" className="btn btn-gh btn-md">🗺 Rota</a>
          </div>
        </div>

        {o.status === 'AGENDADO' && (
          <button disabled={acao.isPending} onClick={() => acao.mutate({ caminho: '/checkin', comGps: true }, { onSuccess: () => toast('Check-in feito — localização registrada') })} className="btn btn-pri btn-lg w-full py-4">
            {gps ? '📍 Obtendo localização…' : '📍 Fazer check-in no local'}
          </button>
        )}

        {emAndamento && (
          <>
            {/* PRODUTOS */}
            <div className="card p-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-[11px] font-extrabold uppercase tracking-[.14em] text-ink-900">Produtos aplicados</h2>
                <button onClick={() => setProdutoAberto(true)} className="btn btn-pri btn-sm">+ Lançar</button>
              </div>
              {o.produtos.length === 0 ? <p className="text-sm text-ink-400">Nenhum ainda. Lance cada produto com o lote.</p> : (
                <ul className="divide-y divide-ink-100">
                  {o.produtos.map((p) => (
                    <li key={p.id} className="flex items-center gap-2 py-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-ink-900">{p.produto.nome}</div>
                        <div className="text-[11px] text-ink-400">Lote {p.lote.codigo}{p.qrLidoEm ? ` · ✓ QR ${hora(p.qrLidoEm)}` : ''}</div>
                      </div>
                      <span className="num font-bold">{qtd(p.quantidade)} {p.produto.unidade}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* PONTOS COM QR */}
            {o.tipoServico.exigeQR && (
              <div className="card p-4">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-[11px] font-extrabold uppercase tracking-[.14em] text-ink-900">Pontos com QR</h2>
                  <span className="num text-sm font-extrabold">{o.leituras.length}/{o.pontosDoLocal.length}</span>
                </div>
                <button onClick={() => setScanner({ titulo: 'Ponto de monitoramento', aoLer: (c, manual) => setLeitura({ codigo: c, manual, ponto: o.pontosDoLocal.find((p) => p.codigoQR === c) }) })}
                  className="btn btn-dark btn-md mb-3 w-full">📷 Escanear ponto</button>
                <ul className="space-y-1.5">
                  {o.pontosDoLocal.map((pt) => {
                    const l = lidos.get(pt.id);
                    return (
                      <li key={pt.id} className={`flex items-center gap-2 rounded-lg border p-2.5 text-sm ${l ? 'border-ink-900 bg-ink-50' : 'border-dashed border-ink-300'}`}>
                        <span className={`grid h-5 w-5 place-items-center rounded text-[10px] font-bold ${l ? 'bg-ink-900 text-brand-500' : 'bg-ink-100 text-ink-400'}`}>{l ? '✓' : '○'}</span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-ink-900">{pt.codigo} · {pt.local}</div>
                          <div className="text-[11px] text-ink-400">{l ? `${l.condicao} · ${hora(l.lidoEm)}` : pt.tipo}</div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* ASSINATURA */}
            <Assinatura atual={o.assinaturaNome} imagem={o.assinaturaImagem} sugestao={contato?.nome} carregando={acao.isPending}
              aoSalvar={(nome, imagem) => acao.mutate({ caminho: '/assinatura', corpo: { nome, imagem } }, { onSuccess: () => toast('Assinatura registrada') })} />

            {o.pendencias.length > 0 && (
              <div className="rounded-xl border border-brand-300 bg-brand-50 p-3">
                <div className="mb-1 text-xs font-extrabold uppercase tracking-wider text-ink-900">Falta para concluir</div>
                <ul className="space-y-0.5 text-sm text-ink-800">{o.pendencias.map((p) => <li key={p}>• {p}</li>)}</ul>
              </div>
            )}

            <button onClick={() => setFechar(true)} disabled={o.pendencias.length > 0} className="btn btn-dark btn-lg w-full py-4">✓ Finalizar atendimento</button>
            <button onClick={() => setNaoExec(true)} className="w-full py-2 text-sm text-ink-500 underline">Não foi possível executar</button>
          </>
        )}

        {o.status === 'CONCLUIDO' && <div className="rounded-xl bg-ink-900 py-4 text-center font-bold text-brand-500">✓ Atendimento concluído</div>}
      </div>

      {scanner && (
        <Suspense fallback={<div className="fixed inset-0 z-[70] grid place-items-center bg-ink-900 text-sm text-ink-300">Abrindo câmera…</div>}>
          <QrLeitor titulo={scanner.titulo} aoFechar={() => setScanner(null)} aoLer={(c, manual) => { const entregar = scanner.aoLer; setScanner(null); entregar(c, manual); }} />
        </Suspense>
      )}

      {produtoAberto && (
        <LancarProduto produtos={produtos.data ?? []} veiculo={veiculo.data} ehTecnico={usuario?.papel === 'TECNICO'}
          aoFechar={() => setProdutoAberto(false)}
          abrirScanner={(titulo, aoLer) => setScanner({ titulo, aoLer })}
          aoLancar={(corpo) => acao.mutate({ caminho: '/produtos', corpo, comGps: true }, {
            onSuccess: () => { setProdutoAberto(false); toast('Produto lançado — baixa feita no estoque do veículo'); },
          })}
          enviando={acao.isPending || gps} />
      )}

      {leitura && (
        <RegistrarPonto leitura={leitura} enviando={acao.isPending || gps} aoFechar={() => setLeitura(null)}
          aoSalvar={(corpo) => acao.mutate({ caminho: '/leituras', corpo: { codigoQR: leitura.codigo, manual: leitura.manual, ...corpo }, comGps: true }, {
            onSuccess: () => { setLeitura(null); toast('Ponto registrado'); },
          })} />
      )}

      <FecharOS aberto={fechar} enviando={acao.isPending} aoFechar={() => setFechar(false)}
        aoConfirmar={(verificacoes) => acao.mutate({ caminho: '/concluir', corpo: { verificacoes } }, { onSuccess: () => { setFechar(false); toast('OS concluída. Escritório já vê.'); } })} />

      <NaoExecutar aberto={naoExec} enviando={acao.isPending} aoFechar={() => setNaoExec(false)}
        aoConfirmar={(motivo) => acao.mutate({ caminho: '/nao-executar', corpo: { motivo } }, { onSuccess: () => { setNaoExec(false); toast('Registrado como não executada', true); } })} />
    </div>
  );
}

function Assinatura({ atual, imagem, sugestao, aoSalvar, carregando }: {
  atual?: string | null; imagem?: string | null; sugestao?: string;
  aoSalvar: (nome: string, imagem: string) => void; carregando: boolean;
}) {
  const [nome, setNome] = useState(sugestao ?? '');
  const [traco, setTraco] = useState<string | null>(null);

  if (atual) {
    return (
      <div className="card p-4 text-sm">
        <div><span className="font-bold text-ink-900">✓ Assinado por</span> {atual}</div>
        {imagem && <img src={imagem} alt={`Assinatura de ${atual}`} className="mt-2 h-24 w-full rounded-lg bg-white object-contain" />}
      </div>
    );
  }
  return (
    <div className="card p-4">
      <h2 className="mb-2 text-[11px] font-extrabold uppercase tracking-[.14em] text-ink-900">Assinatura do cliente</h2>
      <label className="lbl" htmlFor="assinante">Nome de quem recebeu o serviço</label>
      <input id="assinante" className="fld mb-3" value={nome} onChange={(e) => setNome(e.target.value)} />
      <PadAssinatura aoMudar={setTraco} />
      <button disabled={nome.trim().length < 2 || !traco || carregando}
        onClick={() => traco && aoSalvar(nome.trim(), traco)} className="btn btn-gh btn-md mt-3 w-full">
        Confirmar assinatura
      </button>
    </div>
  );
}

function LancarProduto({ produtos, veiculo, ehTecnico, aoFechar, abrirScanner, aoLancar, enviando }: {
  produtos: Produto[]; veiculo?: Veiculo; ehTecnico: boolean; aoFechar: () => void;
  abrirScanner: (titulo: string, aoLer: (c: string, manual: boolean) => void) => void;
  aoLancar: (corpo: Record<string, unknown>) => void; enviando: boolean;
}) {
  const [produtoId, setProdutoId] = useState('');
  const [loteId, setLoteId] = useState('');
  const [codigoQR, setCodigoQR] = useState('');
  const [qrManual, setQrManual] = useState(false);
  const [quantidade, setQuantidade] = useState('');
  const p = produtos.find((x) => x.id === produtoId);
  const saldoDe = (loteIdX: string) => veiculo?.itens.find((i) => i.loteId === loteIdX)?.quantidade;
  const centesimos = Math.round(Number(quantidade.replace(',', '.')) * 100);

  // Técnico só vê o que tem no carro dele.
  const disponiveis = ehTecnico ? produtos.filter((x) => veiculo?.itens.some((i) => i.produtoId === x.id && i.quantidade > 0)) : produtos;
  const loteQR = p?.lotes.find((l) => l.codigoQR === codigoQR);

  const pronto = p && centesimos > 0 && (p.exigeQR ? !!codigoQR : !!loteId);

  return (
    <Modal aberto aoFechar={aoFechar} grupo="Aplicação" titulo="Lançar produto" largura="max-w-md"
      rodape={<button disabled={!pronto || enviando} className="btn btn-pri btn-lg w-full"
        onClick={() => aoLancar({ quantidade: centesimos, ...(p?.exigeQR ? { codigoQR, manual: qrManual } : { loteId }) })}>
        {enviando ? 'Enviando…' : 'Lançar produto'}
      </button>}>
      <div className="space-y-4">
        <div>
          <label className="lbl">Produto</label>
          <select className="fld" value={produtoId} onChange={(e) => { setProdutoId(e.target.value); setLoteId(''); setCodigoQR(''); }}>
            <option value="">— selecione —</option>
            {disponiveis.map((x) => <option key={x.id} value={x.id}>{x.nome}{x.exigeQR ? ' (exige QR)' : ''}</option>)}
          </select>
          {ehTecnico && disponiveis.length === 0 && <p className="mt-1 text-xs text-brand-700">Seu veículo está sem produto. Peça abastecimento.</p>}
        </div>

        {p?.exigeQR ? (
          <div className="rounded-xl border-2 border-ink-900 p-3">
            <div className="mb-2 text-sm font-bold text-ink-900">Produto controlado</div>
            <p className="mb-3 text-xs text-ink-600">Escaneie o QR da etiqueta do frasco, aqui no local. É a prova de que o lote foi usado neste cliente.</p>
            {codigoQR ? (
              <div className="rounded-lg bg-ink-50 p-2.5 text-sm">
                ✓ <span className="font-mono">{codigoQR}</span>{qrManual && <span className="ml-1.5 rounded bg-brand-500 px-1 text-[10px] font-bold text-ink-900">digitado</span>}
                {loteQR ? <span className="block text-xs text-ink-500">Lote {loteQR.codigo}{saldoDe(loteQR.id) !== undefined ? ` · saldo ${qtd(saldoDe(loteQR.id))} ${p.unidade}` : ''}</span>
                  : <span className="block text-xs text-brand-700">Código não corresponde a um lote deste produto — a API vai recusar.</span>}
              </div>
            ) : (
              <button onClick={() => abrirScanner(`Lote de ${p.nome}`, (c, manual) => { setCodigoQR(c); setQrManual(manual); })} className="btn btn-dark btn-md w-full">📷 Escanear QR do lote</button>
            )}
          </div>
        ) : p && (
          <div>
            <label className="lbl">Lote</label>
            <select className="fld" value={loteId} onChange={(e) => setLoteId(e.target.value)}>
              <option value="">— selecione —</option>
              {p.lotes.filter((l) => !ehTecnico || (saldoDe(l.id) ?? 0) > 0).map((l) => (
                <option key={l.id} value={l.id}>{l.codigo}{saldoDe(l.id) !== undefined ? ` · saldo ${qtd(saldoDe(l.id))} ${p.unidade}` : ''}</option>
              ))}
            </select>
          </div>
        )}

        {p && (
          <div>
            <label className="lbl">Quantidade usada ({p.unidade})</label>
            <input className="fld num" inputMode="decimal" placeholder="0,5" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
            {p.dosePadrao && <p className="mt-1 text-xs text-ink-400">Dose padrão: {p.dosePadrao}</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}

function RegistrarPonto({ leitura, aoFechar, aoSalvar, enviando }: {
  leitura: { ponto?: PontoQR; codigo: string; manual: boolean }; aoFechar: () => void;
  aoSalvar: (c: Record<string, unknown>) => void; enviando: boolean;
}) {
  const [condicao, setCondicao] = useState('Intacta');
  const [acaoTomada, setAcaoTomada] = useState('Nenhuma');
  const [observacao, setObservacao] = useState('');
  return (
    <Modal aberto aoFechar={aoFechar} grupo={leitura.codigo} titulo={leitura.ponto ? `${leitura.ponto.codigo} · ${leitura.ponto.local}` : 'Ponto não reconhecido'} largura="max-w-md"
      rodape={<button disabled={enviando} onClick={() => aoSalvar({ condicao, acao: acaoTomada, observacao: observacao || undefined })} className="btn btn-pri btn-lg w-full">{enviando ? 'Enviando…' : 'Registrar ponto'}</button>}>
      {!leitura.ponto && (
        <div className="mb-4 rounded-lg border border-brand-300 bg-brand-50 p-3 text-sm">
          Este QR não está na lista deste endereço. Se for de outro cliente, o sistema vai recusar.
        </div>
      )}
      <div className="space-y-4">
        <div><label className="lbl">Condição encontrada</label>
          <select className="fld" value={condicao} onChange={(e) => setCondicao(e.target.value)}>{CONDICOES.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label className="lbl">Ação tomada</label>
          <select className="fld" value={acaoTomada} onChange={(e) => setAcaoTomada(e.target.value)}>{ACOES.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label className="lbl">Observação</label>
          <input className="fld" value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="opcional" /></div>
      </div>
    </Modal>
  );
}

function FecharOS({ aberto, aoFechar, aoConfirmar, enviando }: { aberto: boolean; aoFechar: () => void; aoConfirmar: (v: string) => void; enviando: boolean }) {
  const [texto, setTexto] = useState('');
  return (
    <Modal aberto={aberto} aoFechar={aoFechar} grupo="Conclusão" titulo="Finalizar atendimento" largura="max-w-md"
      rodape={<button disabled={enviando} onClick={() => aoConfirmar(texto)} className="btn btn-dark btn-lg w-full">{enviando ? 'Enviando…' : 'Finalizar OS'}</button>}>
      <label className="lbl">Verificações e recomendações ao cliente</label>
      <textarea className="fld min-h-[110px]" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Pontos críticos encontrados, orientação de vedação, higiene…" />
      <p className="mt-2 text-xs text-ink-400">Ao finalizar, o escritório vê na hora e a cobrança é atualizada.</p>
    </Modal>
  );
}

function NaoExecutar({ aberto, aoFechar, aoConfirmar, enviando }: { aberto: boolean; aoFechar: () => void; aoConfirmar: (m: string) => void; enviando: boolean }) {
  const [motivo, setMotivo] = useState('');
  const MOTIVOS = ['Cliente ausente no local', 'Cliente pediu remarcação', 'Chuva / condição climática', 'Local não preparado', 'Veículo quebrado'];
  return (
    <Modal aberto={aberto} aoFechar={aoFechar} grupo="Ocorrência" titulo="Não foi possível executar" largura="max-w-md"
      rodape={<button disabled={motivo.trim().length < 3 || enviando} onClick={() => aoConfirmar(motivo)} className="btn btn-dark btn-lg w-full">Registrar</button>}>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {MOTIVOS.map((m) => <button key={m} onClick={() => setMotivo(m)} className={`rounded-full px-3 py-1 text-xs font-semibold ${motivo === m ? 'bg-ink-900 text-white' : 'bg-ink-100 text-ink-600'}`}>{m}</button>)}
      </div>
      <textarea className="fld min-h-[80px]" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Descreva o que aconteceu" />
    </Modal>
  );
}
