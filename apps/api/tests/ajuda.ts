import { criarApp } from '../src/app.js';

type App = Awaited<ReturnType<typeof criarApp>>;
let app: App | undefined;

/** Uma instância da API por arquivo de teste, sem abrir porta de rede. */
export async function api(): Promise<App> {
  if (!app) {
    const nova = await criarApp();
    await nova.ready();
    app = nova;
  }
  return app;
}

export async function fechar() {
  await app?.close();
  app = undefined;
}

export async function entrar(email: string, senha = 'Ratinset@2026') {
  const r = await (await api()).inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, senha } });
  if (r.statusCode !== 200) throw new Error(`login falhou para ${email}: ${r.body}`);
  return r.json().accessToken as string;
}

export async function chamar(metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, token?: string, payload?: unknown) {
  const r = await (await api()).inject({
    method: metodo,
    url: `/api/v1${url}`,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload: payload as never,
  });
  return { status: r.statusCode, corpo: r.body ? r.json() : null };
}

