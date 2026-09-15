import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth';
import type { Papel } from './lib/tipos';
import Layout from './components/Layout';
import { Carregando } from './components/ui';
import Entrar from './pages/Entrar';

// Cada tela carrega sob demanda: o técnico no celular não baixa o código do financeiro.
const Painel = lazy(() => import('./pages/Painel'));
const Agenda = lazy(() => import('./pages/Agenda'));
const Ordens = lazy(() => import('./pages/Ordens'));
const OrdemDetalhe = lazy(() => import('./pages/OrdemDetalhe'));
const Clientes = lazy(() => import('./pages/Clientes'));
const ClienteFicha = lazy(() => import('./pages/ClienteFicha'));
const Contratos = lazy(() => import('./pages/Contratos'));
const Financeiro = lazy(() => import('./pages/Financeiro'));
const Estoque = lazy(() => import('./pages/Estoque'));
const Relatorios = lazy(() => import('./pages/Relatorios'));
const Equipe = lazy(() => import('./pages/Equipe'));
const Campo = lazy(() => import('./pages/campo/Campo'));
const CampoOS = lazy(() => import('./pages/campo/CampoOS'));

function Protegida({ papeis, children }: { papeis: Papel[]; children: ReactNode }) {
  const { usuario, carregando } = useAuth();
  if (carregando) return <Carregando texto="Verificando sessão…" />;
  if (!usuario) return <Navigate to="/entrar" replace />;
  if (!papeis.includes(usuario.papel)) return <Navigate to={usuario.papel === 'TECNICO' ? '/campo' : '/'} replace />;
  return <>{children}</>;
}

const ESCRITORIO: Papel[] = ['ADMIN', 'OPERADOR', 'RT'];
const COMERCIAL: Papel[] = ['ADMIN', 'OPERADOR'];

export default function App() {
  return (
    <Suspense fallback={<Carregando />}>
      <Routes>
        <Route path="/entrar" element={<Entrar />} />

        <Route path="/campo" element={<Protegida papeis={['TECNICO', 'ADMIN', 'RT']}><Campo /></Protegida>} />
        <Route path="/campo/os/:id" element={<Protegida papeis={['TECNICO', 'ADMIN', 'RT']}><CampoOS /></Protegida>} />

        <Route element={<Protegida papeis={ESCRITORIO}><Layout /></Protegida>}>
          <Route index element={<Painel />} />
          <Route path="agenda" element={<Agenda />} />
          <Route path="os" element={<Ordens />} />
          <Route path="os/:id" element={<OrdemDetalhe />} />
          <Route path="estoque" element={<Estoque />} />
          <Route path="relatorios" element={<Relatorios />} />
          <Route path="clientes" element={<Protegida papeis={COMERCIAL}><Clientes /></Protegida>} />
          <Route path="clientes/:id" element={<Protegida papeis={COMERCIAL}><ClienteFicha /></Protegida>} />
          <Route path="contratos" element={<Protegida papeis={COMERCIAL}><Contratos /></Protegida>} />
          <Route path="financeiro" element={<Protegida papeis={COMERCIAL}><Financeiro /></Protegida>} />
          <Route path="equipe" element={<Protegida papeis={['ADMIN']}><Equipe /></Protegida>} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
