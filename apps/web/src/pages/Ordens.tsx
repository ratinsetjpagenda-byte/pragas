import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import type { OSResumo, Paginado, StatusOS } from '../lib/tipos';
import { brl, data, hora, nomeCurto } from '../lib/formato';
import { Avatar, Cabecalho, CaixaErro, Carregando, Chip, SeloStatus, Vazio } from '../components/ui';

export default function Ordens() {
  const navegar = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusOS | ''>('');
  const [pagina, setPagina] = useState(1);

  const params = new URLSearchParams({ pagina: String(pagina), porPagina: '50' });
  if (q.trim()) params.set('q', q.trim());
  if (status) params.set('status', status);

  const os = useQuery({ queryKey: ['os', 'lista', params.toString()], queryFn: () => api<Paginado<OSResumo>>(`/os?${params}`) });
  const totalPaginas = os.data ? Math.max(1, Math.ceil(os.data.total / 50)) : 1;

  return (
    <>
      <Cabecalho grupo="OPERAÇÃO" titulo="Ordens de Serviço" sub="Toda OS nasce de um agendamento."
        acoes={<Link to="/agenda?novo=1" className="btn btn-pri btn-md">+ Novo agendamento</Link>} />

      <div className="card overflow-hidden">
        <div className="grid gap-2 border-b border-ink-100 p-4 sm:grid-cols-3">
          <input className="fld sm:col-span-2" placeholder="Buscar por nº da OS, cliente ou CNPJ…" value={q}
            onChange={(e) => { setQ(e.target.value); setPagina(1); }} />
          <select className="fld" value={status} onChange={(e) => { setStatus(e.target.value as StatusOS | ''); setPagina(1); }}>
            <option value="">Todos os status</option>
            <option value="AGENDADO">Agendado</option><option value="EM_ANDAMENTO">Em andamento</option>
            <option value="CONCLUIDO">Concluído</option><option value="NAO_EXECUTADO">Não executado</option>
            <option value="CANCELADO">Cancelado</option>
          </select>
        </div>

        {os.error && <div className="p-4"><CaixaErro erro={os.error} /></div>}
        {os.isLoading ? <Carregando /> : !os.data?.itens.length ? (
          <div className="p-4"><Vazio icone="📄" texto="Nenhuma OS com esses filtros." /></div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="tb">
                <thead><tr><th>OS</th><th>Data</th><th>Cliente</th><th>Serviço</th><th>Técnico</th><th>Origem</th><th>Status</th><th className="text-right">Valor</th></tr></thead>
                <tbody>
                  {os.data.itens.map((o) => (
                    <tr key={o.id} className="cursor-pointer" onClick={() => navegar(`/os/${o.id}`)}>
                      <td className="font-mono text-xs text-ink-400">#{o.numero}</td>
                      <td className="num whitespace-nowrap"><span className="font-semibold text-ink-800">{data(o.dataAgendada)}</span> <span className="text-ink-400">{hora(o.dataAgendada)}</span></td>
                      <td className="font-semibold text-ink-800">{o.cliente.nome}</td>
                      <td className="whitespace-nowrap text-ink-600">{o.tipoServico.nome}</td>
                      <td><span className="inline-flex items-center gap-2"><Avatar nome={o.tecnico.nome} /><span className="text-xs text-ink-600">{nomeCurto(o.tecnico.nome)}</span></span></td>
                      <td>{o.contrato ? <Chip ativo>{o.contrato.numero}</Chip> : <Chip>Avulso</Chip>}</td>
                      <td><SeloStatus s={o.status} /></td>
                      <td className="num whitespace-nowrap text-right font-bold text-ink-900">{o.valor === undefined ? '—' : o.valor === 0 && o.contrato ? <span className="text-xs font-semibold text-ink-400">no contrato</span> : brl(o.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-ink-100 bg-ink-50 p-3 text-xs text-ink-500">
              <span><b className="text-ink-900">{os.data.total}</b> ordens de serviço</span>
              <div className="flex items-center gap-2">
                <button disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)} className="btn btn-gh btn-sm">‹ Anterior</button>
                <span className="num">{pagina} / {totalPaginas}</span>
                <button disabled={pagina >= totalPaginas} onClick={() => setPagina((p) => p + 1)} className="btn btn-gh btn-sm">Próxima ›</button>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
