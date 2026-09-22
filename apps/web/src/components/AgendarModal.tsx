import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api, ErroApi } from '../lib/api';
import type { Endereco, OSDetalhe, Paginado } from '../lib/tipos';
import { brl, isoLocal } from '../lib/formato';
import { CaixaErro, Chip, Modal, useToast } from './ui';
import NovoClienteModal from './NovoClienteModal';
import { documento as formatarDoc } from '../lib/formato';

interface ClienteLista { id: string; nome: string; documento: string; enderecos: Endereco[] }
interface ClienteFicha { id: string; nome: string; enderecos: Endereco[] }
interface TipoServico { id: string; nome: string; duracaoMin: number; valorBase: number; exigeQR: boolean }
interface Pessoa { id: string; nome: string; papel: string }

export default function AgendarModal({ aberto, aoFechar, inicial }: {
  aberto: boolean; aoFechar: () => void; inicial?: { data?: string; tecnicoId?: string; clienteId?: string };
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const navegar = useNavigate();

  const [busca, setBusca] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');
  const [clienteNome, setClienteNome] = useState('');
  const [cadastrando, setCadastrando] = useState(false);
  const [f, setF] = useState({
    clienteId: inicial?.clienteId ?? '', enderecoId: '', tipoServicoId: '', tecnicoId: inicial?.tecnicoId ?? '',
    responsavelTecnicoId: '', data: inicial?.data ?? isoLocal(new Date()), hora: '09:00',
    valorReais: '', formaPagamento: 'PIX', parcelas: 1, confirmacao: 'NAO_CONFIRMADO', observacoes: '',
  });
  const mudar = (campo: keyof typeof f, valor: string | number) => setF((x) => ({ ...x, [campo]: valor }));

  // Espera o usuário parar de digitar: sem isso é uma requisição por tecla.
  useEffect(() => {
    const t = setTimeout(() => setBuscaAplicada(busca.trim()), 300);
    return () => clearTimeout(t);
  }, [busca]);

  // A API já procura por nome, razão social, nº do cliente e CPF/CNPJ (só os dígitos).
  const clientes = useQuery({
    queryKey: ['clientes', 'busca', buscaAplicada],
    enabled: aberto && !f.clienteId && buscaAplicada.length >= 2,
    queryFn: () => api<Paginado<ClienteLista>>(`/clientes?porPagina=8&q=${encodeURIComponent(buscaAplicada)}`),
  });

  function escolher(c: { id: string; nome: string }) {
    setF((x) => ({ ...x, clienteId: c.id, enderecoId: '' }));
    setClienteNome(c.nome);
    setBusca('');
  }
  const ficha = useQuery({
    queryKey: ['cliente', f.clienteId], enabled: aberto && !!f.clienteId,
    queryFn: () => api<ClienteFicha>(`/clientes/${f.clienteId}`),
  });
  const tipos = useQuery({ queryKey: ['tipos-servico'], enabled: aberto, queryFn: () => api<TipoServico[]>('/catalogo/tipos-servico') });
  const equipe = useQuery({ queryKey: ['equipe', 'resumo'], enabled: aberto, queryFn: () => api<Pessoa[]>('/equipe/resumo') });

  // Cliente escolhido: pré-seleciona o endereço principal.
  useEffect(() => {
    const e = ficha.data?.enderecos.find((x) => x.principal) ?? ficha.data?.enderecos[0];
    if (e) setF((x) => ({ ...x, enderecoId: e.id }));
    if (ficha.data) setClienteNome((n) => n || ficha.data.nome);
  }, [ficha.data]);

  const tipo = tipos.data?.find((t) => t.id === f.tipoServicoId);

  const salvar = useMutation({
    mutationFn: (ignorarConflito: boolean) => api<OSDetalhe>('/os', {
      metodo: 'POST',
      corpo: {
        clienteId: f.clienteId, enderecoId: f.enderecoId, tipoServicoId: f.tipoServicoId, tecnicoId: f.tecnicoId,
        responsavelTecnicoId: f.responsavelTecnicoId || undefined,
        dataAgendada: new Date(`${f.data}T${f.hora}:00`).toISOString(),
        valorCentavos: f.valorReais ? Math.round(Number(f.valorReais.replace(',', '.')) * 100) : undefined,
        formaPagamento: f.formaPagamento, parcelas: Number(f.parcelas), confirmacao: f.confirmacao,
        observacoes: f.observacoes || undefined, ignorarConflito,
      },
    }),
    onSuccess: (os) => {
      qc.invalidateQueries({ queryKey: ['os'] });
      qc.invalidateQueries({ queryKey: ['painel'] });
      toast(`OS #${os.numero} criada e enviada ao técnico`);
      aoFechar();
      navegar(`/os/${os.id}`);
    },
  });

  const conflito = salvar.error instanceof ErroApi && salvar.error.codigo === 'REGRA_NEGOCIO'
    && (salvar.error.detalhes as { conflitos?: unknown[] } | undefined)?.conflitos;

  const tecnicos = equipe.data?.filter((p) => p.papel === 'TECNICO') ?? [];
  const rts = equipe.data?.filter((p) => p.papel === 'RT') ?? [];
  const pronto = f.clienteId && f.enderecoId && f.tipoServicoId && f.tecnicoId && f.data && f.hora;

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} grupo="Agenda" titulo="Novo agendamento" largura="max-w-3xl"
      rodape={<>
        <button disabled={!pronto || salvar.isPending} onClick={() => salvar.mutate(false)} className="btn btn-pri btn-lg">
          {salvar.isPending ? 'Salvando…' : 'Salvar e gerar OS'}
        </button>
        {conflito && <button onClick={() => salvar.mutate(true)} className="btn btn-dark btn-md">Agendar mesmo assim</button>}
        <button onClick={aoFechar} className="btn btn-gh btn-md ml-auto">Cancelar</button>
      </>}>
      <div className="space-y-6">
        <div className="rounded-xl border border-brand-300 bg-brand-50 p-3 text-xs text-ink-800">
          Ao salvar, a <b>Ordem de Serviço é criada</b> e aparece no celular do técnico.
        </div>

        <fieldset>
          <legend className="mb-3 text-sm font-bold uppercase tracking-wide text-ink-900">1 · Cliente</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="lbl" htmlFor="busca-cliente">Cliente *</label>
              {f.clienteId ? (
                <div className="flex items-center gap-3 rounded-xl border-[1.5px] border-ink-900 bg-ink-50 px-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-ink-900">{clienteNome || 'Cliente selecionado'}</span>
                    <span className="block text-xs text-ink-500">
                      {ficha.data?.enderecos.length ? `${ficha.data.enderecos.length} endereço(s) cadastrado(s)` : 'carregando endereços…'}
                    </span>
                  </span>
                  <button type="button" onClick={() => { setF((x) => ({ ...x, clienteId: '', enderecoId: '' })); setClienteNome(''); }}
                    className="btn btn-gh btn-sm">Trocar</button>
                </div>
              ) : (
                <>
                  <input id="busca-cliente" className="fld" autoComplete="off"
                    placeholder="Digite o nome ou o CPF/CNPJ do cliente"
                    value={busca} onChange={(e) => setBusca(e.target.value)} />
                  {buscaAplicada.length >= 2 && (
                    <div className="mt-2 overflow-hidden rounded-xl border border-ink-200">
                      {clientes.isLoading && <p className="px-3 py-3 text-sm text-ink-400">Procurando…</p>}
                      {clientes.data?.itens.map((c) => (
                        <button type="button" key={c.id} onClick={() => escolher(c)}
                          className="flex w-full items-center gap-3 border-b border-ink-100 px-3 py-2.5 text-left last:border-0 hover:bg-brand-50">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-ink-900">{c.nome}</span>
                            <span className="block truncate text-xs text-ink-400">
                              {formatarDoc(c.documento)}{c.enderecos?.[0] ? ` · ${c.enderecos[0].bairro}` : ''}
                            </span>
                          </span>
                          <Chip>usar</Chip>
                        </button>
                      ))}
                      {clientes.data && clientes.data.itens.length === 0 && (
                        <div className="px-3 py-4 text-center">
                          <p className="text-sm text-ink-500">Nenhum cliente com “{buscaAplicada}”.</p>
                          <button type="button" onClick={() => setCadastrando(true)} className="btn btn-pri btn-sm mt-2">
                            + Cadastrar este cliente agora
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="hint mt-1.5">
                    Cliente novo?{' '}
                    <button type="button" onClick={() => setCadastrando(true)} className="font-bold text-ink-900 underline">
                      Cadastrar agora
                    </button>{' '}
                    — o cadastro completo abre aqui e já volta para o agendamento.
                  </div>
                </>
              )}
            </div>
            <div className="sm:col-span-2">
              <label className="lbl">Endereço de execução *</label>
              <select className="fld" value={f.enderecoId} onChange={(e) => mudar('enderecoId', e.target.value)} disabled={!ficha.data}>
                {ficha.data?.enderecos.map((e) => <option key={e.id} value={e.id}>{e.logradouro}, {e.numero} — {e.bairro} ({e.tipo})</option>)}
              </select>
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-3 text-sm font-bold uppercase tracking-wide text-ink-900">2 · Serviço e horário</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <label className="lbl">Tipo de serviço *</label>
              <select className="fld" value={f.tipoServicoId} onChange={(e) => mudar('tipoServicoId', e.target.value)}>
                <option value="">— selecione —</option>
                {tipos.data?.map((t) => <option key={t.id} value={t.id}>{t.nome} · {t.duracaoMin} min · {brl(t.valorBase)}{t.exigeQR ? ' · pontos com QR' : ''}</option>)}
              </select>
            </div>
            <div><label className="lbl">Data *</label><input type="date" className="fld" value={f.data} onChange={(e) => mudar('data', e.target.value)} /></div>
            <div><label className="lbl">Horário *</label><input type="time" className="fld" value={f.hora} onChange={(e) => mudar('hora', e.target.value)} /></div>
            <div>
              <label className="lbl">Técnico *</label>
              <select className="fld" value={f.tecnicoId} onChange={(e) => mudar('tecnicoId', e.target.value)}>
                <option value="">— selecione —</option>
                {tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="lbl">Responsável Técnico (RT)</label>
              <select className="fld" value={f.responsavelTecnicoId} onChange={(e) => mudar('responsavelTecnicoId', e.target.value)}>
                <option value="">—</option>
                {rts.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="lbl">Observações para o técnico</label>
              <textarea className="fld min-h-[70px]" placeholder="Cão no quintal, chave na portaria, só após as 15h…" value={f.observacoes} onChange={(e) => mudar('observacoes', e.target.value)} />
            </div>
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-3 text-sm font-bold uppercase tracking-wide text-ink-900">3 · Cobrança</legend>
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="lbl">Valor (R$)</label>
              <input className="fld num" inputMode="decimal" placeholder={tipo ? String(tipo.valorBase / 100) : ''} value={f.valorReais} onChange={(e) => mudar('valorReais', e.target.value)} />
            </div>
            <div>
              <label className="lbl">Pagamento</label>
              <select className="fld" value={f.formaPagamento} onChange={(e) => mudar('formaPagamento', e.target.value)}>
                <option value="PIX">PIX</option><option value="BOLETO">Boleto</option>
              </select>
            </div>
            <div>
              <label className="lbl">Parcelas</label>
              <select className="fld" value={f.parcelas} onChange={(e) => mudar('parcelas', Number(e.target.value))}>
                {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}x</option>)}
              </select>
            </div>
            <div>
              <label className="lbl">Confirmação</label>
              <select className="fld" value={f.confirmacao} onChange={(e) => mudar('confirmacao', e.target.value)}>
                <option value="NAO_CONFIRMADO">Não confirmado</option>
                <option value="CONFIRMADO_MANUAL">Confirmado</option>
                <option value="CONFIRMADO_EMAIL">Por e-mail</option>
              </select>
            </div>
          </div>
        </fieldset>

        {salvar.error && <CaixaErro erro={salvar.error} />}
      </div>

      {/* Cadastro completo sem sair do agendamento: ao salvar, o cliente já vem selecionado. */}
      {cadastrando && (
        <NovoClienteModal
          aoFechar={() => setCadastrando(false)}
          aoCriar={(c) => { escolher(c); qc.invalidateQueries({ queryKey: ['clientes'] }); }}
        />
      )}
    </Modal>
  );
}
