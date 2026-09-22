import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import type { Endereco, Paginado } from '../lib/tipos';
import { documento } from '../lib/formato';
import { Cabecalho, CaixaErro, Carregando, Chip, Vazio } from '../components/ui';
import NovoClienteModal from '../components/NovoClienteModal';

interface ClienteLista {
  id: string; numero: string; nome: string; razaoSocial?: string | null; documento: string; tipo: 'PF' | 'PJ';
  prospecto: boolean; ativo: boolean; enderecos: Endereco[]; telefones: { numero: string }[];
  _count: { ordens: number; contratos: number };
}


export default function Clientes() {
  const navegar = useNavigate();
  const [q, setQ] = useState('');
  const [situacao, setSituacao] = useState('');
  const [novo, setNovo] = useState(false);

  const p = new URLSearchParams({ porPagina: '50' });
  if (q.trim()) p.set('q', q.trim());
  if (situacao) p.set('situacao', situacao);
  const lista = useQuery({ queryKey: ['clientes', p.toString()], queryFn: () => api<Paginado<ClienteLista>>(`/clientes?${p}`) });

  return (
    <>
      <Cabecalho grupo="COMERCIAL" titulo="Clientes" sub={lista.data ? `${lista.data.total} cadastrados` : undefined}
        acoes={<button onClick={() => setNovo(true)} className="btn btn-pri btn-md">+ Novo cliente</button>} />

      <div className="card overflow-hidden">
        <div className="grid gap-2 border-b border-ink-100 p-4 sm:grid-cols-3">
          <input className="fld sm:col-span-2" placeholder="Nome, CNPJ/CPF ou nº do cliente…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="fld" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
            <option value="">Todas as situações</option><option value="ativo">Ativos</option>
            <option value="prospecto">Prospectos</option><option value="inativo">Inativos</option>
          </select>
        </div>
        {lista.error && <div className="p-4"><CaixaErro erro={lista.error} /></div>}
        {lista.isLoading ? <Carregando /> : !lista.data?.itens.length ? (
          <div className="p-4"><Vazio icone="👥" texto="Nenhum cliente encontrado." acao={<button onClick={() => setNovo(true)} className="btn btn-pri btn-sm">Cadastrar cliente</button>} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="tb">
              <thead><tr><th>Nº</th><th>Cliente</th><th>CPF / CNPJ</th><th>Tipo de local</th><th>Rota</th><th>Situação</th><th className="text-center">OS</th></tr></thead>
              <tbody>
                {lista.data.itens.map((c) => {
                  const e = c.enderecos[0];
                  return (
                    <tr key={c.id} className="cursor-pointer" onClick={() => navegar(`/clientes/${c.id}`)}>
                      <td className="font-mono text-xs text-ink-400">{c.numero}</td>
                      <td><span className="block font-bold text-ink-900">{c.nome}</span><span className="block text-[11px] text-ink-400">{c.razaoSocial ?? c.tipo}</span></td>
                      <td className="font-mono text-xs">{documento(c.documento)}</td>
                      <td>{e ? <Chip ativo>{e.tipo}</Chip> : '—'}</td>
                      <td className="text-xs text-ink-600">{e?.rota?.nome ?? '—'}</td>
                      <td>{c.prospecto ? <Chip>Prospecto</Chip> : c.ativo ? <Chip ativo>Ativo</Chip> : <Chip>Inativo</Chip>}</td>
                      <td className="num text-center font-bold">{c._count.ordens}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {novo && <NovoClienteModal aoFechar={() => setNovo(false)} aoCriar={(c) => navegar(`/clientes/${c.id}`)} />}
    </>
  );
}
