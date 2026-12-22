import fp from 'fastify-plugin';
import fastifyStatic from '@fastify/static';
import { env } from '../env.js';

/**
 * Entrega o frontend pela própria API, quando WEB_DIR está definida.
 *
 * Existe para o deploy de serviço único (Render): site e API no mesmo endereço,
 * que é o que o cookie SameSite=Strict exige. No docker-compose quem faz isso
 * é o nginx, e WEB_DIR fica vazia.
 *
 * Os cabeçalhos repetem os do apps/web/nginx.conf. A CSP do helmet é a da API
 * (default-src 'none') e quebraria a tela, por isso a página recebe a sua.
 */
const CSP_SITE = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export default fp(async (app) => {
  if (!env.WEB_DIR) return;

  await app.register(fastifyStatic, {
    root: env.WEB_DIR,
    // Sem isso, uma rota de tela como /agenda vira 404 do static em vez de cair no index.html.
    wildcard: true,
    // O Cache-Control vem do setHeaders abaixo; ligado, o padrão do plugin o sobrescreve.
    cacheControl: false,
    setHeaders(res, caminho) {
      res.setHeader('Content-Security-Policy', CSP_SITE);
      // Câmera (QR) e localização (prova de presença) só para o próprio site.
      res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=(), payment=()');
      // Arquivos com hash no nome nunca mudam; o index.html nunca vai para cache,
      // senão um deploy novo demora a chegar.
      res.setHeader(
        'Cache-Control',
        /[\\/]assets[\\/]/.test(caminho) ? 'public, max-age=31536000, immutable' : 'no-cache',
      );
    },
  });
});
