import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api, ErroApi } from '../lib/api';
import type { Endereco, OSDetalhe, Paginado } from '../lib/tipos';
import { brl, isoLocal } from '../lib/formato';
import { CaixaErro, Modal, useToast } from './ui';

interface ClienteLista { id: string; nome: string; documento: string }
interface ClienteFicha { id: string; enderecos: Endereco[] }
interface TipoServico { id: string; nome: string; duracaoMin: number; valorBase: number; exigeQR: boolean }
interface Pessoa { id: string; nome: string; papel: string }

export default function AgendarModal({ aberto, aoFechar, inicial }: {
  aberto: boolean; aoFechar: () => void; inicial?: { data?: string; tecnicoId?: string; clienteId?: string };
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const navegar = useNavigate();

  const [busca, setBusca] = useState('');
  const [f, setF] = useState({
    clienteId: inicial?.clienteId ?? '', enderecoId: '', tipoServicoId: '', tecnicoId: inicial?.tecnicoId ?? '',
    responsavelTecnicoId: '', data: inicial?.data ?? isoLocal(new Date()), hora: '09:00',
    valorReais: '', formaPagamento: 'PIX', parcelas: 1, confirmacao: 'NAO_CONFIRMADO', observacoes: '',
  });
  const mudar = (campo: keyof typeof f, valor: string | number) => setF((x) => ({ ...x, [campo]: valor }));

  const clientes = useQuery({
    queryKey: ['clientes', 'busca', busca], enabled: aberto,
    queryFn: () => api<Paginado<ClienteLista>>(`/clientes?porPagina=30${busca ? `&q=${encodeURIComponent(busca)}` : ''}`),
  });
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
              <label className="lbl">Buscar cliente</label>
              <input className="fld" placeholder="Nome, CNPJ ou nº do cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <div>
              <label className="lbl">Cliente *</label>
              <select className="fld" value={f.clienteId} onChange={(e) => mudar('clienteId', e.target.value)}>
                <option value="">— selecione —</option>
                {clientes.data?.itens.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            <div>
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
                <option value="PIX">PIX</option><option value="BOLETO">Boleto</option><option value="DINHEIRO">Dinheiro</option>
                <option value="CARTAO">Cartão</option><option value="SEM_FATURAMENTO">Sem faturamento</option>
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
    </Modal>
  );
}
