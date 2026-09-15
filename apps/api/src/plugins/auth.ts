import fp from 'fastify-plugin';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Papel } from '@prisma/client';
import { verificarAccessToken } from '../lib/tokens.js';
import { ErroNaoAutenticado, ErroSemPermissao } from '../lib/erros.js';

declare module 'fastify' {
  interface FastifyRequest {
    usuario?: { id: string; tenantId: string; papel: Papel; nome: string };
  }
  interface FastifyInstance {
    autenticar: (req: FastifyRequest, rep: FastifyReply) => Promise<void>;
    exigirPapel: (
      ...papeis: Papel[]
    ) => (req: FastifyRequest, rep: FastifyReply) => Promise<void>;
  }
}

/**
 * Autenticação + autorização por papel.
 *
 * Regra de ouro do multi-tenant: o tenantId vem SEMPRE do token, nunca do
 * corpo ou da query da requisição. Se viesse do cliente, qualquer usuário
 * autenticado leria dados de outra empresa trocando um parâmetro.
 */
export default fp(async (app) => {
  app.decorateRequest('usuario', undefined);

  app.decorate('autenticar', async (req: FastifyRequest) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw ErroNaoAutenticado();

    const token = header.slice(7).trim();
    if (!token) throw ErroNaoAutenticado();

    try {
      const p = await verificarAccessToken(token);
      req.usuario = { id: p.sub, tenantId: p.tid, papel: p.papel, nome: p.nome };
    } catch {
      throw ErroNaoAutenticado('Sessão expirada. Entre novamente.');
    }
  });

  app.decorate(
    'exigirPapel',
    (...papeis: Papel[]) =>
      async (req: FastifyRequest) => {
        if (!req.usuario) throw ErroNaoAutenticado();
        if (!papeis.includes(req.usuario.papel)) throw ErroSemPermissao();
      },
  );
});

/** Atalho: o tenant do usuário logado, com erro claro se a rota esqueceu de autenticar. */
export function contexto(req: FastifyRequest) {
  if (!req.usuario) throw ErroNaoAutenticado();
  return req.usuario;
}
