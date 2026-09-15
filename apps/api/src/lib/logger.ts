import pino from 'pino';
import { env, ehProducao, ehTeste } from '../env.js';

/**
 * Log estruturado (JSON) em produção, legível no desenvolvimento.
 * A lista de redact existe para que senha, token e cookie nunca cheguem ao arquivo de log.
 */
export const logger = pino({
  level: ehTeste ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.body.senha',
      'req.body.senhaAtual',
      'req.body.novaSenha',
      'req.body.refreshToken',
      'res.headers["set-cookie"]',
      '*.senhaHash',
      '*.tokenHash',
    ],
    censor: '[redigido]',
  },
  transport: ehProducao
    ? undefined
    : {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
      },
  base: { servico: 'ratinset-api', ambiente: env.NODE_ENV },
});
