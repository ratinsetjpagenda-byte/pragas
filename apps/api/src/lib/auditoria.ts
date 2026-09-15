import type { FastifyRequest } from 'fastify';
import { prisma } from './prisma.js';
import { logger } from './logger.js';

/**
 * Trilha de auditoria das ações que mexem em dinheiro, estoque ou execução.
 * Nunca derruba a operação: se a auditoria falhar, registra no log e segue.
 */
export async function auditar(
  req: FastifyRequest,
  dados: {
    acao: string;
    entidade: string;
    entidadeId?: string;
    antes?: unknown;
    depois?: unknown;
  },
) {
  const u = req.usuario;
  if (!u) return;
  try {
    await prisma.auditLog.create({
      data: {
        tenantId: u.tenantId,
        usuarioId: u.id,
        acao: dados.acao,
        entidade: dados.entidade,
        entidadeId: dados.entidadeId,
        antes: (dados.antes ?? undefined) as never,
        depois: (dados.depois ?? undefined) as never,
        ip: req.ip,
      },
    });
  } catch (err) {
    logger.error({ err, acao: dados.acao }, 'falha ao gravar auditoria');
  }
}
