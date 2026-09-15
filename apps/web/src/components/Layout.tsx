import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import type { Papel } from '../lib/tipos';
import { Marca } from './ui';
import TrocarSenha from './TrocarSenha';
import { iniciais, nomeCurto } from '../lib/formato';

const MENU: { grupo: string; itens: { para: string; nome: string; icone: string; papeis: Papel[] }[] }[] = [
  { grupo: 'OPERAÇÃO', itens: [
    { para: '/', nome: 'Painel', icone: '📊', papeis: ['ADMIN', 'OPERADOR', 'RT'] },
    { para: '/agenda', nome: 'Agenda', icone: '📅', papeis: ['ADMIN', 'OPERADOR', 'RT'] },
    { para: '/os', nome: 'Ordens de Serviço', icone: '📄', papeis: ['ADMIN', 'OPERADOR', 'RT'] },
  ]},
  { grupo: 'COMERCIAL', itens: [
    { para: '/clientes', nome: 'Clientes', icone: '👥', papeis: ['ADMIN', 'OPERADOR'] },
    { para: '/contratos', nome: 'Contratos', icone: '📑', papeis: ['ADMIN', 'OPERADOR'] },
    { para: '/financeiro', nome: 'Cobranças', icone: '💰', papeis: ['ADMIN', 'OPERADOR'] },
  ]},
  { grupo: 'SUPRIMENTOS', itens: [
    { para: '/estoque', nome: 'Estoque', icone: '📦', papeis: ['ADMIN', 'OPERADOR', 'RT'] },
  ]},
  { grupo: 'GESTÃO', itens: [
    { para: '/relatorios', nome: 'Relatórios', icone: '📈', papeis: ['ADMIN', 'OPERADOR', 'RT'] },
    { para: '/equipe', nome: 'Equipe e acessos', icone: '🔐', papeis: ['ADMIN'] },
  ]},
];

const NOME_PAPEL: Record<Papel, string> = { ADMIN: 'Administrador', OPERADOR: 'Operador', RT: 'Resp. Técnico', TECNICO: 'Técnico' };

export default function Layout() {
  const { usuario, sair } = useAuth();
  const navegar = useNavigate();
  const [menuMovel, setMenuMovel] = useState(false);
  const [senha, setSenha] = useState(false);
  if (!usuario) return null;

  const nav = (
    <nav className="space-y-0.5 p-3">
      {MENU.map((g) => {
        const itens = g.itens.filter((i) => i.papeis.includes(usuario.papel));
        if (!itens.length) return null;
        return (
          <div key={g.grupo}>
            <div className="px-3 pb-1 pt-3 text-[10px] font-bold tracking-[.16em] text-ink-500">{g.grupo}</div>
            {itens.map((i) => (
              <NavLink key={i.para} to={i.para} end={i.para === '/'} onClick={() => setMenuMovel(false)}
                className={({ isActive }) =>
                  `relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                    isActive ? 'bg-brand-500/12 text-white before:absolute before:bottom-[18%] before:left-0 before:top-[18%] before:w-[3px] before:rounded-r before:bg-brand-500' : 'text-ink-300 hover:bg-white/5 hover:text-white'
                  }`}>
                <span className="w-5 text-center">{i.icone}</span> {i.nome}
              </NavLink>
            ))}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-full">
      <aside className="sticky top-0 hidden h-screen w-64 flex-shrink-0 flex-col bg-ink-900 text-ink-300 lg:flex">
        <div className="border-b border-white/10 p-5 text-white"><Marca /></div>
        <div className="flex-1 overflow-y-auto">{nav}</div>
        <div className="border-t border-white/10 p-3">
          <div className="flex items-center gap-3 px-2 py-2">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-brand-500 text-xs font-extrabold text-ink-900">{iniciais(usuario.nome)}</div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-white">{nomeCurto(usuario.nome)}</div>
              <div className="text-[11px] font-semibold text-brand-500">{NOME_PAPEL[usuario.papel]}</div>
            </div>
          </div>
          <button onClick={() => setSenha(true)} className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white/5 hover:text-white">🔑 Trocar senha</button>
          <button onClick={async () => { await sair(); navegar('/entrar'); }} className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white/5 hover:text-white">↩ Sair</button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 bg-ink-900 px-4 text-white lg:hidden">
          <button onClick={() => setMenuMovel((v) => !v)} className="grid h-9 w-9 place-items-center rounded-lg bg-white/10" aria-label="Menu">☰</button>
          <Marca pequena />
          <button onClick={async () => { await sair(); navegar('/entrar'); }} className="ml-auto rounded-lg bg-white/10 px-3 py-1.5 text-xs">Sair</button>
        </header>
        {menuMovel && <div className="bg-ink-900 lg:hidden">{nav}</div>}
        <main className="mx-auto max-w-[1500px] p-4 lg:p-7"><Outlet /></main>
      </div>
      {senha && <TrocarSenha aoFechar={() => setSenha(false)} />}
    </div>
  );
}
