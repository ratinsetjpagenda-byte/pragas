import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { OSDetalhe } from '../lib/tipos';
import { brl, data, dataHora, documento, hora, qtd } from '../lib/formato';
import { CaixaErro, Campo, Carregando, Chip, Modal, Secao, SeloConfirmacao, SeloParcela, SeloStatus, useToast } from '../components/ui';

type Aba = 'dados' | 'execucao' | 'aplicacao' | 'financeiro';

export default function OrdemDetalhe() {
  const { id } = useParams();
  const { tem } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [aba, setAba] = useState<Aba>('dados');
  const [cancelar, setCancelar] = useState(false);
  const [motivo, setMotivo] = useState('');

  const q = useQuery({ queryKey: ['os', id], queryFn: () => api<OSDetalhe>(`/os/${id}`) });

  const acao = useMutation({
    mutationFn: (v: { caminho: string; corpo?: unknown; metodo?: string }) => api(`/os/${id}${v.caminho}`, { metodo: v.metodo ?? 'POST', corpo: v.corpo ?? {} }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['os'] }); qc.invalidateQueries({ queryKey: ['painel'] }); },
  });

  if (q.isLoading) return <Carregando />;
  if (q.error || !q.data) return <CaixaErro erro={q.error} />;
  const o = q.data;
  const contato = o.cliente.contatos.find((c) => c.paraOS) ?? o.cliente.contatos[0];
  const pontosLidos = new Set(o.leituras.map((l) => l.ponto.id));

  const abas: [Aba, string][] = [['dados', 'Dados'], ['execucao', 'Execução'], ['aplicacao', 'Aplicação']];
  if (o.parcelas) abas.push(['financeiro', 'Financeiro']);

  return (
    <>
      <div className="mb-4"><Link to="/os" className="text-sm font-semibold text-ink-500 hover:text-ink-900">← Ordens de Serviço</Link></div>

      <div className="card overflow-hidden">
        <div className="relative overflow-hidden bg-ink-900 p-6 text-white">
          <div className="absolute -right-12 -top-12 h-48 w-48 rounded-full bg-brand-500/20 blur-2xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs text-ink-400">Ordem de Serviço</div>
              <h1 className="text-3xl font-extrabold tracking-tight">#{o.numero}</h1>
              <div className="mt-1 text-sm text-ink-300">{o.cliente.nome} · {o.tipoServico.nome}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SeloStatus s={o.status} />
              {o.contrato ? <Chip ativo>{o.contrato.numero}</Chip> : <Chip>Avulso</Chip>}
            </div>
          </div>
        </div>

        <div className="flex overflow-x-auto border-b border-ink-200 px-2">
          {abas.map(([k, n]) => (
            <button key={k} onClick={() => setAba(k)} className={`whitespace-nowrap border-b-[2.5px] px-4 py-3 text-sm font-bold ${aba === k ? 'border-brand-500 text-ink-900' : 'border-transparent text-ink-500 hover:text-ink-900'}`}>{n}</button>
          ))}
        </div>

        <div className="p-6">
          {aba === 'dados' && (
            <>
              <Secao titulo="Cliente">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Campo rotulo="Cliente" valor={<Link to={`/clientes/${o.cliente.id}`} className="underline decoration-brand-500 decoration-2">{o.cliente.razaoSocial || o.cliente.nome}</Link>} />
                  <Campo rotulo="CPF / CNPJ" valor={documento(o.cliente.documento)} />
                  <Campo rotulo="Contato no local" valor={contato ? `${contato.nome}${contato.cargo ? ` (${contato.cargo})` : ''} · ${contato.telefone ?? ''}` : '—'} />
                  <Campo rotulo="Endereço" valor={<>{o.endereco.logradouro}, {o.endereco.numero} — {o.endereco.bairro}<span className="block text-xs font-normal text-ink-400">{o.endereco.tipo}{o.endereco.lat ? ' · coordenadas cadastradas' : ' · SEM coordenadas: GPS não será conferido'}</span></>} />
                </div>
              </Secao>
              <Secao titulo="Agendamento">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Campo rotulo="Data e hora" valor={dataHora(o.dataAgendada)} />
                  <Campo rotulo="Duração" valor={`${o.duracaoMin} min`} />
                  <Campo rotulo="Confirmação" valor={<SeloConfirmacao c={o.confirmacao} />} />
                  <Campo rotulo="Técnico" valor={o.tecnico.nome} />
                  <Campo rotulo="Responsável Técnico" valor={o.responsavelTecnico ? `${o.responsavelTecnico.nome}${o.responsavelTecnico.registroCRQ ? ` · ${o.responsavelTecnico.registroCRQ}` : ''}` : '—'} />
                  <Campo rotulo="Garantia" valor={`${o.garantiaMeses} ${o.garantiaMeses === 1 ? 'mês' : 'meses'}`} />
                  <div className="sm:col-span-3"><Campo rotulo="Observações" valor={o.observacoes} /></div>
                </div>
              </Secao>
            </>
          )}

          {aba === 'execucao' && (
            <>
              <Secao titulo="Presença no local">
                <div className="grid gap-4 sm:grid-cols-3">
                  <Campo rotulo="Check-in" valor={o.checkinEm ? dataHora(o.checkinEm) : 'Ainda não'} />
                  <Campo rotulo="Conclusão" valor={o.checkoutEm ? dataHora(o.checkoutEm) : '—'} />
                  <Campo rotulo="Assinatura" valor={o.assinaturaNome ? `${o.assinaturaNome} às ${hora(o.assinaturaEm)}` : 'Pendente'} />
                  {o.assinaturaImagem && (
                    <img src={o.assinaturaImagem} alt={`Assinatura de ${o.assinaturaNome}`}
                      className="mt-1 h-24 w-full rounded-lg border border-ink-200 bg-white object-contain" />
                  )}
                </div>
              </Secao>
              {o.pendencias.length > 0 && (
                <Secao titulo="O que falta para concluir">
                  <ul className="space-y-1.5">{o.pendencias.map((p) => <li key={p} className="rounded-lg border border-brand-300 bg-brand-50 px-3 py-2 text-sm">• {p}</li>)}</ul>
                </Secao>
              )}
              {o.verificacoes && <Secao titulo="Verificações e recomendações"><p className="rounded-xl bg-ink-50 p-4 text-sm text-ink-700">{o.verificacoes}</p></Secao>}
              {o.motivoNaoExecucao && <Secao titulo="Motivo"><p className="text-sm">{o.motivoNaoExecucao}</p></Secao>}
            </>
          )}

          {aba === 'aplicacao' && (
            <>
              <Secao titulo="Produtos aplicados">
                {o.produtos.length === 0 ? <p className="text-sm text-ink-400">Nenhum produto lançado ainda — o técnico lança pelo celular.</p> : (
                  <div className="overflow-x-auto rounded-xl border border-ink-200">
                    <table className="tb">
                      <thead><tr><th>Produto</th><th>Lote</th><th>Qtd.</th><th>Dose</th><th>Comprovação</th></tr></thead>
                      <tbody>{o.produtos.map((p) => (
                        <tr key={p.id}>
                          <td className="font-semibold text-ink-900">{p.produto.nome}</td>
                          <td className="font-mono text-xs">{p.lote.codigo}<span className="block text-[10px] text-ink-400">val. {data(p.lote.validade)}</span></td>
                          <td className="num font-bold">{qtd(p.quantidade)} {p.produto.unidade}</td>
                          <td className="text-xs">{p.dose ?? '—'}</td>
                          <td className="text-xs">{p.qrLidoEm
                            ? <span className="font-semibold text-ink-900">✓ QR {p.qrManual ? 'digitado' : 'escaneado'} {hora(p.qrLidoEm)}{p.qrDistanciaM != null && <span className="font-normal text-ink-400"> · {p.qrDistanciaM} m</span>}{p.qrManual && <span className="ml-1.5"><Chip>etiqueta danificada</Chip></span>}</span>
                            : p.produto.exigeQR ? <Chip>sem QR</Chip> : <span className="text-ink-400">não exige</span>}</td>
                        </tr>))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Secao>

              {o.tipoServico.exigeQR && (
                <Secao titulo="Pontos com QR" extra={<span className="num text-xs font-bold text-ink-900">{o.leituras.length}/{o.pontosDoLocal.length} lidos</span>}>
                  <div className="overflow-x-auto rounded-xl border border-ink-200">
                    <table className="tb">
                      <thead><tr><th>Ponto</th><th>Local</th><th>Leitura</th><th>Condição</th><th>Ação</th></tr></thead>
                      <tbody>{o.pontosDoLocal.map((pt) => {
                        const l = o.leituras.find((x) => x.ponto.id === pt.id);
                        return (
                          <tr key={pt.id}>
                            <td className="font-mono text-xs font-bold">{pt.codigo}<span className="block text-[10px] font-normal text-ink-400">{pt.codigoQR}</span></td>
                            <td className="text-ink-600">{pt.local}</td>
                            <td className="text-xs">{l ? <span className="font-semibold">✓ {l.manual ? 'digitado' : 'escaneado'} {hora(l.lidoEm)}{l.distanciaM != null && <span className="font-normal text-ink-400"> · {l.distanciaM} m</span>}</span> : <Chip>não lido</Chip>}</td>
                            <td>{l ? <Chip ativo={l.condicao === 'Intacta'}>{l.condicao}</Chip> : '—'}</td>
                            <td className="text-xs text-ink-600">{l?.acao ?? '—'}</td>
                          </tr>
                        );
                      })}</tbody>
                    </table>
                  </div>
                  {!pontosLidos.size && o.pontosDoLocal.length === 0 && <p className="mt-2 text-xs text-ink-400">Nenhum ponto instalado neste endereço.</p>}
                </Secao>
              )}
            </>
          )}

          {aba === 'financeiro' && o.parcelas && (
            <Secao titulo="Parcelas">
              <div className="mb-4 grid gap-4 sm:grid-cols-3">
                <Campo rotulo="Valor" valor={brl(o.valor)} />
                <Campo rotulo="Pagamento" valor={o.formaPagamento} />
              </div>
              {o.parcelas.length === 0 ? <p className="text-sm text-ink-400">Sem cobrança (visita, garantia ou faturado pelo contrato).</p> : (
                <div className="overflow-x-auto rounded-xl border border-ink-200">
                  <table className="tb">
                    <thead><tr><th>Parcela</th><th>Vencimento</th><th>Valor</th><th>Situação</th></tr></thead>
                    <tbody>{o.parcelas.map((p) => (
                      <tr key={p.id}><td className="num font-bold">{p.numero}</td><td className="num">{data(p.vencimento)}</td><td className="num font-bold">{brl(p.valor)}</td><td><SeloParcela s={p.estado} /></td></tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </Secao>
          )}

          {acao.error && <CaixaErro erro={acao.error} />}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-ink-100 bg-ink-50 p-4">
          {o.status !== 'CONCLUIDO' && o.status !== 'CANCELADO' && (
            <Link to={`/campo/os/${o.id}`} className="btn btn-dark btn-md">📱 Abrir no modo campo</Link>
          )}
          {tem('ADMIN', 'OPERADOR') && o.status === 'AGENDADO' && o.confirmacao === 'NAO_CONFIRMADO' && (
            <button onClick={() => acao.mutate({ caminho: '/confirmacao', metodo: 'PATCH', corpo: { confirmacao: 'CONFIRMADO_MANUAL' } }, { onSuccess: () => toast('Marcado como confirmado') })} className="btn btn-gh btn-md">✓ Cliente confirmou</button>
          )}
          {tem('ADMIN', 'OPERADOR') && o.status === 'AGENDADO' && (
            <button onClick={() => setCancelar(true)} className="btn btn-gh btn-md ml-auto">Cancelar OS</button>
          )}
        </div>
      </div>

      <Modal aberto={cancelar} aoFechar={() => setCancelar(false)} grupo={`OS #${o.numero}`} titulo="Cancelar ordem de serviço" largura="max-w-md"
        rodape={<>
          <button onClick={() => setCancelar(false)} className="btn btn-gh btn-md flex-1">Voltar</button>
          <button disabled={motivo.trim().length < 3 || acao.isPending} className="btn btn-dark btn-md flex-1"
            onClick={() => acao.mutate({ caminho: '/cancelar', corpo: { motivo } }, { onSuccess: () => { setCancelar(false); toast('OS cancelada', true); } })}>
            Confirmar cancelamento
          </button>
        </>}>
        <label className="lbl">Motivo *</label>
        <textarea className="fld min-h-[90px]" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Cliente pediu remarcação, local fechado…" />
        <p className="mt-2 text-xs text-ink-400">A OS continua no histórico com o motivo. A cobrança é cancelada.</p>
      </Modal>
    </>
  );
}
