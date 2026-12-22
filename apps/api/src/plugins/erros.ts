import fp from 'fastify-plugin';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { ErroApp } from '../lib/erros.js';
import { env, ehProducao } from '../env.js';

/**
 * Handler único de erro.
 *
 * Princípio: o cliente recebe uma mensagem útil e nada mais.
 * Stack trace, SQL e nome de coluna ficam no log do servidor — devolver isso
 * ao navegador é entregar o mapa do banco para quem estiver sondando.
 */
export default fp(async (app) => {
  app.setNotFoundHandler((req, rep) => {
    // Com o site servido pela API (WEB_DIR), uma rota de tela como /agenda abre o
    // index.html e o React Router resolve. Só GET sem extensão: um .js que sumiu
    // depois de um deploy continua 404, em vez de virar HTML com tipo errado.
    if (env.WEB_DIR && req.method === 'GET' && !req.url.startsWith('/api/') && !/\.\w+(\?|$)/.test(req.url)) {
      return rep.sendFile('index.html');
    }
    rep.status(404).send({
      erro: { codigo: 'ROTA_NAO_ENCONTRADA', mensagem: `Rota ${req.method} ${req.url} não existe.` },
    });
  });

  app.setErrorHandler((erro, req, rep) => {
    const requestId = req.id;
    const err = erro as Error & { statusCode?: number };

    if (err instanceof ErroApp) {
      req.log.info({ codigo: err.codigo, status: err.status }, err.message);
      return rep.status(err.status).send({
        erro: { codigo: err.codigo, mensagem: err.message, detalhes: err.detalhes, requestId },
      });
    }

    if (err instanceof ZodError) {
      const campos = err.issues.map((i) => ({ campo: i.path.join('.'), mensagem: i.message }));
      return rep.status(422).send({
        erro: { codigo: 'VALIDACAO', mensagem: 'Confira os campos destacados.', detalhes: campos, requestId },
      });
    }

    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2002') {
        const alvo = (err.meta?.target as string[] | undefined)?.join(', ') ?? 'registro';
        return rep.status(409).send({
          erro: { codigo: 'DUPLICADO', mensagem: `Já existe um registro com este ${alvo}.`, requestId },
        });
      }
      if (err.code === 'P2025') {
        return rep.status(404).send({
          erro: { codigo: 'NAO_ENCONTRADO', mensagem: 'Registro não encontrado.', requestId },
        });
      }
      if (err.code === 'P2003') {
        return rep.status(409).send({
          erro: {
            codigo: 'EM_USO',
            mensagem: 'Este registro está sendo usado em outro lugar e não pode ser removido.',
            requestId,
          },
        });
      }
    }

    // Rate limit do @fastify/rate-limit chega como statusCode 429.
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status === 429) {
      const msg = (erro as { erro?: { mensagem?: string } }).erro?.mensagem;
      return rep.status(429).send({
        erro: { codigo: 'MUITAS_REQUISICOES', mensagem: msg ?? 'Muitas requisições. Aguarde um instante.', requestId },
      });
    }
    if (status < 500) {
      return rep.status(status).send({
        erro: { codigo: 'REQUISICAO_INVALIDA', mensagem: err.message, requestId },
      });
    }

    req.log.error({ err, requestId }, 'erro não tratado');
    return rep.status(500).send({
      erro: {
        codigo: 'ERRO_INTERNO',
        mensagem: 'Algo deu errado do nosso lado. Tente de novo em instantes.',
        requestId, // o usuário passa esse id para o suporte achar o log exato
        ...(ehProducao ? {} : { debug: err.message }),
      },
    });
  });
});
