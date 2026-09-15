import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, aoExpirar, definirToken, restaurarSessao } from './api';
import type { Papel, Usuario } from './tipos';

interface Ctx {
  usuario: Usuario | null;
  carregando: boolean;
  entrar: (email: string, senha: string) => Promise<Usuario>;
  sair: () => Promise<void>;
  tem: (...papeis: Papel[]) => boolean;
}

const AuthCtx = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);

  const limpar = useCallback(() => {
    definirToken(null);
    setUsuario(null);
  }, []);

  useEffect(() => {
    aoExpirar(limpar);
    // Recarregou a página: o token de acesso sumiu da memória, mas o cookie pode estar válido.
    restaurarSessao()
      .then(async (ok) => { if (ok) setUsuario(await api<Usuario>('/auth/eu')); })
      .catch(limpar)
      .finally(() => setCarregando(false));
  }, [limpar]);

  const entrar = async (email: string, senha: string) => {
    const r = await api<{ accessToken: string; usuario: Usuario }>('/auth/login', {
      metodo: 'POST', corpo: { email, senha }, tentarRenovar: false,
    });
    definirToken(r.accessToken);
    setUsuario(r.usuario);
    return r.usuario;
  };

  const sair = async () => {
    await api('/auth/logout', { metodo: 'POST', corpo: {} }).catch(() => undefined);
    limpar();
  };

  const tem = (...papeis: Papel[]) => !!usuario && papeis.includes(usuario.papel);

  return <AuthCtx.Provider value={{ usuario, carregando, entrar, sair, tem }}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useAuth fora do AuthProvider');
  return c;
}
