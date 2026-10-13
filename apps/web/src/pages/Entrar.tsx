import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { ErroApi } from '../lib/api';
import { Marca } from '../components/ui';

export default function Entrar() {
  const { entrar, usuario } = useAuth();
  const navegar = useNavigate();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  if (usuario) return <Navigate to={usuario.papel === 'TECNICO' ? '/campo' : '/'} replace />;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const u = await entrar(email.trim(), senha);
      navegar(u.papel === 'TECNICO' ? '/campo' : '/', { replace: true });
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Sem conexão com o servidor.');
      setSenha('');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-ink-900 p-12 text-white lg:flex">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-500/20 blur-3xl" />
        <div className="relative"><Marca /></div>
        <div className="relative max-w-md">
          <div className="mb-7 h-1.5 w-14 rounded-full bg-brand-500" />
          <h2 className="text-4xl font-extrabold leading-[1.1] tracking-tight">
            Clientes, contratos e a prova de cada visita — <span className="text-brand-500">um sistema só.</span>
          </h2>
          <p className="mt-5 leading-relaxed text-ink-300">
            Agendar já cria a Ordem de Serviço. O técnico comprova a ida escaneando o QR
            de cada ponto no local, com GPS — e a ordem não fecha sem assinatura do cliente.
          </p>
        </div>
        <div className="relative text-xs text-ink-400">João Pessoa/PB</div>
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={enviar} className="w-full max-w-sm">
          <div className="mb-8 lg:hidden"><Marca /></div>
          <div className="card p-8">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink-900">Entrar</h1>
            <p className="mb-6 mt-1 text-sm text-ink-500">Use seu e-mail da Ratinset.</p>

            <label className="lbl" htmlFor="email">E-mail</label>
            <input id="email" type="email" autoComplete="username" required className="fld mb-4"
              value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />

            <label className="lbl" htmlFor="senha">Senha</label>
            <input id="senha" type="password" autoComplete="current-password" required className="fld mb-5"
              value={senha} onChange={(e) => setSenha(e.target.value)} />

            {erro && <div className="mb-4 rounded-lg border border-brand-300 bg-brand-50 p-3 text-sm font-medium text-ink-800" role="alert">{erro}</div>}

            <button type="submit" disabled={enviando} className="btn btn-pri btn-lg w-full">
              {enviando ? 'Entrando…' : 'Entrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
