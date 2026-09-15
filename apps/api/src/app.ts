import Fastify from 'fastify';
import sensible from '@fastify/sensible';
import cookie from '@fastify/cookie';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { randomUUID } from 'node:crypto';
import { env, ehProducao } from './env.js';
import { logger } from './lib/logger.js';
import seguranca from './plugins/seguranca.js';
import auth from './plugins/auth.js';
import erros from './plugins/erros.js';

import rotasHealth from './modules/health/rotas.js';
import rotasAuth from './modules/auth/rotas.js';
import rotasClientes from './modules/clientes/rotas.js';
import rotasOS from './modules/os/rotas.js';
import rotasContratos from './modules/contratos/rotas.js';
import rotasEstoque from './modules/estoque/rotas.js';
import rotasFinanceiro from './modules/financeiro/rotas.js';
import rotasCatalogo from './modules/catalogo/rotas.js';
import rotasEquipe from './modules/equipe/rotas.js';
import rotasRelatorios from './modules/relatorios/rotas.js';

export async function criarApp() {
  const app = Fastify({
    loggerInstance: logger,
    bodyLimit: env.BODY_LIMIT_BYTES,
    // Atrás do nginx o IP real vem no X-Forwarded-For. Só confiamos nesse cabeçalho
    // quando ele chega de rede interna (o proxy). Confiar em qualquer origem (true)
    // permitiria a um cliente forjar o IP e escapar do rate limit.
    trustProxy: env.TRUST_PROXY,
    // Aceita o id do proxy só se tiver formato de id — texto livre vindo do
    // cliente iria direto para o log (injeção de linhas falsas no log).
    genReqId: (req) => {
      const vindo = req.headers['x-request-id'];
      return typeof vindo === 'string' && /^[\w-]{8,64}$/.test(vindo) ? vindo : randomUUID();
    },
    // false é proposital: com o nome do header aqui, o Fastify usa o valor vindo
    // do cliente DIRETO e nunca chama o genReqId acima — a sanitização seria ignorada.
    requestIdHeader: false,
    disableRequestLogging: false,
    ajv: { customOptions: { removeAdditional: 'all', coerceTypes: false } },
  });

  // Devolve o id da requisição: o usuário passa esse número ao suporte e achamos o log exato.
  app.addHook('onSend', async (req, rep) => {
    rep.header('x-request-id', req.id);
  });

  await app.register(sensible);
  await app.register(cookie);
  await app.register(erros);
  await app.register(auth);
  await app.register(seguranca);

  if (env.EXPOR_DOCS && !ehProducao) {
    await app.register(swagger, {
      openapi: { info: { title: 'Ratinset API', version: '0.1.0' } },
    });
    await app.register(swaggerUi, { routePrefix: '/docs' });
  }

  await app.register(rotasHealth);
  await app.register(
    async (api) => {
      await api.register(rotasAuth, { prefix: '/auth' });
      await api.register(rotasClientes, { prefix: '/clientes' });
      await api.register(rotasOS, { prefix: '/os' });
      await api.register(rotasContratos, { prefix: '/contratos' });
      await api.register(rotasEstoque, { prefix: '/estoque' });
      await api.register(rotasFinanceiro, { prefix: '/financeiro' });
      await api.register(rotasCatalogo, { prefix: '/catalogo' });
      await api.register(rotasEquipe, { prefix: '/equipe' });
      await api.register(rotasRelatorios, { prefix: '/relatorios' });
    },
    { prefix: '/api/v1' },
  );

  return app;
}
