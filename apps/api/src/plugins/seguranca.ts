import fp from 'fastify-plugin';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { Redis } from 'ioredis';
import { env, ehProducao, origensPermitidas } from '../env.js';
import { logger } from '../lib/logger.js';

/**
 * Camada de segurança da borda: cabeçalhos, CORS e rate limit.
 */
export default fp(async (app) => {
  // Cabeçalhos de segurança. A API só devolve JSON, então CSP fica restritiva.
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
    hsts: ehProducao ? { maxAge: 31_536_000, includeSubDomains: true, preload: true } : false,
    crossOriginResourcePolicy: { policy: 'same-site' },
  });

  // CORS por allowlist. Origem desconhecida simplesmente não recebe os cabeçalhos
  // CORS — o navegador bloqueia a leitura da resposta. Não lançamos erro: isso virava
  // 500 e poluía o log como falha interna. A proteção contra requisição forjada de outro
  // site vem do cookie SameSite=Strict e do token Bearer, que outro site não obtém.
  await app.register(cors, {
    origin(origin, cb) {
      if (!origin) return cb(null, true); // curl, health check, app mobile
      if (origensPermitidas.includes(origin)) return cb(null, true);
      logger.warn({ origin }, 'origem fora da lista do CORS');
      cb(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    maxAge: 86_400,
  });

  /**
   * Rate limit. Com Redis o limite é compartilhado entre instâncias;
   * sem Redis cai para memória local (suficiente para 1 processo).
   */
  let redis: Redis | undefined;
  if (env.REDIS_URL) {
    redis = new Redis(env.REDIS_URL, {
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: false,
    });
    redis.on('error', (e: Error) => logger.warn({ err: e.message }, 'redis indisponível; rate limit em memória'));
  }

  await app.register(rateLimit, {
    global: true,
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_JANELA,
    redis,
    // Chave = IP real (trustProxy resolve o X-Forwarded-For atrás do nginx).
    // Não usamos o id do usuário: o rate limit roda ANTES da autenticação, e ler
    // o token sem validar deixaria um atacante trocar o id forjado para fugir do limite.
    // A cota global é folgada para um escritório atrás do mesmo NAT; o login tem limite próprio.
    keyGenerator: (req) => req.ip,
    addHeadersOnExceeding: { 'x-ratelimit-remaining': true },
    // Este objeto é LANÇADO pelo plugin e cai no handler de erros: sem statusCode vira 500.
    errorResponseBuilder: (_req, ctx) => ({
      statusCode: 429,
      erro: {
        codigo: 'MUITAS_REQUISICOES',
        mensagem: `Muitas requisições. Tente novamente em ${Math.ceil(ctx.ttl / 1000)}s.`,
      },
    }),
  });

  app.addHook('onClose', async () => {
    await redis?.quit().catch(() => undefined);
  });
});
