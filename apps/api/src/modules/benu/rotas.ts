/**
 * Integração com o Benu: leitura automática e rotas do administrador.
 *
 * Quando roda:
 *  - logo que a API sobe (no plano grátis do Render ela dorme; ao acordar, lê);
 *  - a cada BENU_INTERVALO_MIN enquanto está no ar;
 *  - quando o administrador pede (POST /integracoes/benu/sincronizar).
 * Só uma leitura por vez: um pedido no meio de outra leitura espera por ela.
 */
import type { FastifyInstance } from 'fastify';
import { env } from '../../env.js';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import { contexto } from '../../plugins/auth.js';
import { auditar } from '../../lib/auditoria.js';
import { ErroRegra } from '../../lib/erros.js';
import { sincronizarBenu, DIAS_ANTES, DIAS_DEPOIS, type Resultado } from './sincronizar.js';

let emAndamento: Promise<Resultado> | null = null;

async function tenantDaIntegracao() {
  return prisma.tenant.findUnique({ where: { slug: env.BENU_EMPRESA }, select: { id: true } });
}

function rodar(tenantId: string): Promise<Resultado> {
  if (!env.BENU_TOKEN) throw ErroRegra('Integração com o Benu desligada: falta a chave (BENU_TOKEN).');
  emAndamento ??= sincronizarBenu(tenantId, env.BENU_TOKEN).finally(() => { emAndamento = null; });
  return emAndamento;
}

export default async function rotasBenu(app: FastifyInstance) {
  // ── Leitura automática ──
  if (env.BENU_TOKEN && env.NODE_ENV !== 'test') {
    let relogio: NodeJS.Timeout | undefined;
    const ciclo = async () => {
      try {
        const t = await tenantDaIntegracao();
        if (!t) return logger.warn({ empresa: env.BENU_EMPRESA }, 'benu: empresa da integração não existe');
        await rodar(t.id);
      } catch (err) {
        logger.error({ err }, 'benu: ciclo falhou');
      }
    };
    app.addHook('onReady', async () => {
      // Espera a API terminar de subir antes de ocupar o banco com a leitura.
      relogio = setTimeout(function proximo() {
        void ciclo().finally(() => { relogio = setTimeout(proximo, env.BENU_INTERVALO_MIN * 60_000); relogio.unref(); });
      }, 15_000);
      relogio.unref();
    });
    app.addHook('onClose', async () => clearTimeout(relogio));
  }

  // ── Rotas do administrador ──
  app.addHook('preHandler', app.autenticar);
  const admin = { preHandler: [app.exigirPapel('ADMIN')] };

  app.get('/', admin, async (req) => {
    const u = contexto(req);
    const [t, empresa] = await Promise.all([
      prisma.tenant.findUniqueOrThrow({ where: { id: u.tenantId }, select: { benuSincronizadoEm: true, benuResultado: true } }),
      tenantDaIntegracao(),
    ]);
    const ligada = Boolean(env.BENU_TOKEN) && empresa?.id === u.tenantId;
    const total = await prisma.ordemServico.count({ where: { tenantId: u.tenantId, origem: 'BENU', deletedAt: null } });
    return {
      ligada,
      motivo: !env.BENU_TOKEN ? 'Falta a chave do Benu (BENU_TOKEN) no servidor.' : !ligada ? 'A integração está configurada para outra empresa.' : null,
      intervaloMin: env.BENU_INTERVALO_MIN,
      janela: { diasAntes: DIAS_ANTES, diasDepois: DIAS_DEPOIS },
      lendoAgora: emAndamento !== null,
      ultimaLeitura: t.benuSincronizadoEm,
      resultado: t.benuResultado,
      osDoBenu: total,
    };
  });

  app.post('/sincronizar', { ...admin, config: { rateLimit: { max: 6, timeWindow: '1 minute' } } }, async (req) => {
    const u = contexto(req);
    const empresa = await tenantDaIntegracao();
    if (empresa?.id !== u.tenantId) throw ErroRegra('A integração com o Benu não está ligada para esta empresa.');
    await auditar(req, { acao: 'benu.sincronizar.manual', entidade: 'Integracao' });
    return rodar(u.tenantId);
  });
}
