import type { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma.js';

export default async function rotasHealth(app: FastifyInstance) {
  // Liveness: o processo está de pé. Não toca no banco (não deve derrubar o container por lentidão do banco).
  app.get('/health', { config: { rateLimit: false } }, async () => ({ status: 'ok' }));

  // Readiness: pronto para receber tráfego. Usado pelo healthcheck do Docker/orquestrador.
  app.get('/health/ready', { config: { rateLimit: false } }, async (_req, rep) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', banco: 'ok' };
    } catch {
      return rep.status(503).send({ status: 'indisponivel', banco: 'falhou' });
    }
  });
}
