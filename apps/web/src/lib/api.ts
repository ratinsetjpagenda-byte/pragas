/**
 * Cliente HTTP.
 *
 * Segurança da sessão no navegador:
 *  - access token (15 min) fica SÓ na memória desta aba — some ao fechar/recarregar;
 *  - refresh token fica em cookie httpOnly que o JavaScript nem enxerga;
 *  - ao receber 401, renova uma única vez (várias chamadas simultâneas esperam
 *    a mesma renovação) e repete a chamada original.
 */
const BASE = import.meta.env.VITE_API_URL ?? '/api/v1';

let accessToken: string | null = null;
let renovando: Promise<boolean> | null = null;
let aoPerderSessao: () => void = () => {};

export const definirToken = (t: string | null) => { accessToken = t; };
export const aoExpirar = (fn: () => void) => { aoPerderSessao = fn; };

export class ErroApi extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    message: string,
    readonly detalhes?: unknown,
    readonly requestId?: string,
  ) {
    super(message);
  }
}

async function renovar(): Promise<boolean> {
  if (!renovando) {
    renovando = fetch(`${BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'x-cliente': 'web' },
    })
      .then(async (r) => {
        if (!r.ok) return false;
        definirToken((await r.json()).accessToken);
        return true;
      })
      .catch(() => false)
      .finally(() => { renovando = null; });
  }
  return renovando;
}

export async function api<T = unknown>(
  caminho: string,
  opcoes: { metodo?: string; corpo?: unknown; tentarRenovar?: boolean } = {},
): Promise<T> {
  const { metodo = 'GET', corpo, tentarRenovar = true } = opcoes;

  const r = await fetch(`${BASE}${caminho}`, {
    method: metodo,
    credentials: 'include',
    headers: {
      'x-cliente': 'web',
      ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });

  if (r.status === 401 && tentarRenovar && !caminho.startsWith('/auth/')) {
    if (await renovar()) return api<T>(caminho, { ...opcoes, tentarRenovar: false });
    aoPerderSessao();
  }

  const texto = await r.text();
  const dados = texto ? JSON.parse(texto) : null;

  if (!r.ok) {
    const e = dados?.erro ?? {};
    throw new ErroApi(r.status, e.codigo ?? 'ERRO', e.mensagem ?? 'Não foi possível concluir.', e.detalhes, e.requestId);
  }
  return dados as T;
}

/** Tenta restaurar a sessão ao abrir o app (o cookie pode ainda estar válido). */
export const restaurarSessao = () => renovar();
