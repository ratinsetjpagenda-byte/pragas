import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { data } from '../lib/formato';
import { Cabecalho, CaixaErro, Carregando, Chip, Vazio } from '../components/ui';

interface Garantia { id: string; numero: number; venceEm: string; diasRestantes: number; garantiaMeses: number; cliente: { id: string; nome: string }; tipoServico: { nome: string } }

export default function Relatorios() {
  const garantias = useQuery({ queryKey: ['rel', 'garantias'], queryFn: () => api<Garantia[]>('/relatorios/garantias?dias=60') });

  return (
    <>
      <Cabecalho grupo="GESTÃO" titulo="Relatórios" sub="Garantias vencendo nos próximos 60 dias: hora de oferecer o retorno." />
      <div className="card overflow-hidden">
        {garantias.error && <div className="p-4"><CaixaErro erro={garantias.error} /></div>}
        {garantias.isLoading ? <Carregando /> : (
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
      </div>
    </>
  );
}
