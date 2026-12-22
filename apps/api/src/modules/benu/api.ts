/**
 * Chamada ao Benu ERP. Só leitura: retornoRelatorioOS.
 *
 * - dtInicio/dtFim filtram pela data de execução (dtServico) — a data da agenda;
 * - a resposta vem toda de uma vez (sem paginação): ~12 OS por dia na Ratinset;
 * - OS canceladas só vêm com inCancelamento: true, e aí só elas vêm.
 */
import { env } from '../../env.js';
import { dataBenu, type BenuOS } from './mapear.js';

export class ErroBenu extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'ErroBenu';
  }
}

async function relatorioOS(token: string, corpo: Record<string, unknown>): Promise<BenuOS[]> {
  let res: Response;
  try {
    res = await fetch(`${env.BENU_URL}/servicosOperacionais/retornoRelatorioOS`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token.replace(/^Bearer\s+/i, '')}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (err) {
    throw new ErroBenu(0, `Benu fora do ar ou lento demais (${(err as Error).name}).`);
  }

  const texto = await res.text();
  if (res.status === 401 || res.status === 403) {
    throw new ErroBenu(res.status, 'O Benu recusou a chave. A senha do funcionário dono da chave pode ter sido trocada: gere uma chave nova.');
  }
  if (!res.ok) throw new ErroBenu(res.status, `O Benu respondeu ${res.status}.`);

  let json: { servicos?: unknown; erro?: unknown };
  try {
    json = JSON.parse(texto);
  } catch {
    throw new ErroBenu(res.status, 'O Benu respondeu algo que não é JSON.');
  }
  if (json.erro) throw new ErroBenu(res.status, `O Benu devolveu erro: ${String(json.erro).slice(0, 200)}`);
  if (!Array.isArray(json.servicos)) throw new ErroBenu(res.status, 'Resposta do Benu sem a lista "servicos".');
  return json.servicos as BenuOS[];
}

/** OS da janela: as ativas e as canceladas, em duas chamadas. */
export async function buscarOS(token: string, de: Date, ate: Date) {
  const janela = { dtInicio: dataBenu(de), dtFim: dataBenu(ate) };
  const [ativas, canceladas] = await Promise.all([
    relatorioOS(token, janela),
    relatorioOS(token, { ...janela, inCancelamento: true }),
  ]);
  return { ativas, canceladas };
}
