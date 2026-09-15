import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { contexto } from '../../plugins/auth.js';
import { auditar } from '../../lib/auditoria.js';
import { ErroNaoEncontrado, ErroValidacao } from '../../lib/erros.js';
import { movimentar } from './servico.js';

export default async function rotasEstoque(app: FastifyInstance) {
  app.addHook('preHandler', app.autenticar);

  // Técnico consulta o estoque do próprio veículo; o resto é escritório.
  app.get('/meu-veiculo', { preHandler: [app.exigirPapel('TECNICO')] }, async (req) => {
    const u = contexto(req);
    const centro = await prisma.centroEstoque.findFirst({
      where: { tenantId: u.tenantId, responsavelId: u.id, tipo: 'VEICULO' },
    });
    if (!centro) return { centro: null, itens: [] };
    const itens = await prisma.estoqueSaldo.findMany({
      where: { centroId: centro.id, quantidade: { gt: 0 } },
      include: { produto: true, lote: true },
      orderBy: { produto: { nome: 'asc' } },
    });
    return { centro, itens };
  });

  const escritorio = app.exigirPapel('ADMIN', 'OPERADOR', 'RT');

  app.get('/centros', { preHandler: [escritorio] }, async (req) => {
    const u = contexto(req);
    return prisma.centroEstoque.findMany({
      where: { tenantId: u.tenantId, ativo: true },
      include: { responsavel: { select: { id: true, nome: true } } },
      orderBy: [{ tipo: 'asc' }, { nome: 'asc' }],
    });
  });

  app.get('/saldos', { preHandler: [escritorio] }, async (req) => {
    const u = contexto(req);
    const f = z.object({ centroId: z.string().optional(), produtoId: z.string().optional() }).parse(req.query);
    return prisma.estoqueSaldo.findMany({
      where: {
        tenantId: u.tenantId, quantidade: { gt: 0 },
        ...(f.centroId ? { centroId: f.centroId } : {}),
        ...(f.produtoId ? { produtoId: f.produtoId } : {}),
      },
      include: { centro: true, produto: true, lote: true },
      orderBy: [{ centro: { nome: 'asc' } }, { produto: { nome: 'asc' } }],
    });
  });

  app.get('/movimentos', { preHandler: [escritorio] }, async (req) => {
    const u = contexto(req);
    const f = z
      .object({
        tipo: z.enum(['ENTRADA', 'TRANSFERENCIA', 'CONSUMO', 'DESCARTE', 'AJUSTE']).optional(),
        produtoId: z.string().optional(),
        de: z.coerce.date().optional(),
        ate: z.coerce.date().optional(),
        pagina: z.coerce.number().int().min(1).default(1),
      })
      .parse(req.query);
    const where = {
      tenantId: u.tenantId,
      ...(f.tipo ? { tipo: f.tipo } : {}),
      ...(f.produtoId ? { produtoId: f.produtoId } : {}),
      ...(f.de || f.ate ? { criadoEm: { gte: f.de, lte: f.ate } } : {}),
    };
    const [total, itens] = await prisma.$transaction([
      prisma.movimentoEstoque.count({ where }),
      prisma.movimentoEstoque.findMany({
        where, orderBy: { criadoEm: 'desc' }, skip: (f.pagina - 1) * 50, take: 50,
        include: {
          produto: { select: { nome: true, unidade: true } }, lote: { select: { codigo: true } },
          origem: { select: { nome: true } }, destino: { select: { nome: true } },
          usuario: { select: { nome: true } }, ordem: { select: { id: true, numero: true } },
        },
      }),
    ]);
    return { total, itens };
  });

  /** Alertas: abaixo do mínimo e lote vencendo em 90 dias. */
  app.get('/alertas', { preHandler: [escritorio] }, async (req) => {
    const u = contexto(req);
    const [produtos, totais, lotesVencendo] = await Promise.all([
      prisma.produto.findMany({ where: { tenantId: u.tenantId, ativo: true, estoqueMinimo: { gt: 0 } } }),
      prisma.estoqueSaldo.groupBy({ by: ['produtoId'], where: { tenantId: u.tenantId }, _sum: { quantidade: true } }),
      prisma.lote.findMany({
        where: {
          tenantId: u.tenantId,
          validade: { lte: new Date(Date.now() + 90 * 86_400_000) },
          saldos: { some: { quantidade: { gt: 0 } } },
        },
        include: { produto: { select: { nome: true } } },
      }),
    ]);
    const saldoPor = new Map(totais.map((t) => [t.produtoId, t._sum.quantidade ?? 0]));
    return {
      abaixoDoMinimo: produtos
        .filter((p) => (saldoPor.get(p.id) ?? 0) <= p.estoqueMinimo)
        .map((p) => ({ produtoId: p.id, nome: p.nome, saldo: saldoPor.get(p.id) ?? 0, minimo: p.estoqueMinimo })),
      lotesVencendo: lotesVencendo.map((l) => ({
        loteId: l.id, codigo: l.codigo, produto: l.produto.nome, validade: l.validade,
        vencido: !!l.validade && l.validade < new Date(),
      })),
    };
  });

  const gestao = app.exigirPapel('ADMIN', 'OPERADOR');

  app.post('/entradas', { preHandler: [gestao] }, async (req, rep) => {
    const u = contexto(req);
    const d = z
      .object({
        produtoId: z.string(),
        codigoLote: z.string().min(1).max(40),
        validade: z.coerce.date(),
        fabricacao: z.coerce.date().optional(),
        notaFiscal: z.string().min(1).max(40),
        quantidade: z.number().int().positive(),
        destinoId: z.string(),
      })
      .parse(req.body);

    const [produto, destino] = await Promise.all([
      prisma.produto.findFirst({ where: { id: d.produtoId, tenantId: u.tenantId } }),
      prisma.centroEstoque.findFirst({ where: { id: d.destinoId, tenantId: u.tenantId } }),
    ]);
    if (!produto) throw ErroNaoEncontrado('Produto');
    if (!destino) throw ErroNaoEncontrado('Centro de estoque');
    if (d.validade < new Date()) throw ErroValidacao('Não é possível dar entrada em lote já vencido.');

    const mov = await prisma.$transaction(async (tx) => {
      // Lote novo nasce com o código que vai impresso na etiqueta QR do frasco.
      const lote = await tx.lote.upsert({
        where: { tenantId_produtoId_codigo: { tenantId: u.tenantId, produtoId: d.produtoId, codigo: d.codigoLote } },
        create: {
          tenantId: u.tenantId, produtoId: d.produtoId, codigo: d.codigoLote,
          codigoQR: `RAT-LT-${d.codigoLote.replace(/[^A-Za-z0-9]/g, '').toUpperCase()}`,
          validade: d.validade, fabricacao: d.fabricacao, notaFiscal: d.notaFiscal,
        },
        update: {},
      });
      return movimentar(tx, {
        tenantId: u.tenantId, tipo: 'ENTRADA', produtoId: d.produtoId, loteId: lote.id,
        quantidade: d.quantidade, destinoId: d.destinoId, documento: d.notaFiscal, usuarioId: u.id,
      });
    });
    await auditar(req, { acao: 'estoque.entrada', entidade: 'MovimentoEstoque', entidadeId: mov.id, depois: mov });
    return rep.status(201).send(mov);
  });

  app.post('/transferencias', { preHandler: [gestao] }, async (req, rep) => {
    const u = contexto(req);
    const d = z
      .object({
        produtoId: z.string(), loteId: z.string(), quantidade: z.number().int().positive(),
        origemId: z.string(), destinoId: z.string(),
      })
      .parse(req.body);
    const centros = await prisma.centroEstoque.count({
      where: { tenantId: u.tenantId, id: { in: [d.origemId, d.destinoId] } },
    });
    if (centros !== 2) throw ErroValidacao('Centro de origem ou destino inválido.');

    const mov = await prisma.$transaction((tx) =>
      movimentar(tx, { tenantId: u.tenantId, tipo: 'TRANSFERENCIA', ...d, usuarioId: u.id }),
    );
    await auditar(req, { acao: 'estoque.transferencia', entidade: 'MovimentoEstoque', entidadeId: mov.id, depois: mov });
    return rep.status(201).send(mov);
  });

  app.post('/ajustes', { preHandler: [app.exigirPapel('ADMIN')] }, async (req, rep) => {
    const u = contexto(req);
    const d = z
      .object({
        produtoId: z.string(), loteId: z.string(), centroId: z.string(),
        quantidade: z.number().int().positive(),
        sentido: z.enum(['entrada', 'saida']),
        tipo: z.enum(['AJUSTE', 'DESCARTE']).default('AJUSTE'),
        motivo: z.string().min(5, 'Descreva o motivo do ajuste.').max(300),
      })
      .parse(req.body);

    const mov = await prisma.$transaction((tx) =>
      movimentar(tx, {
        tenantId: u.tenantId, tipo: d.tipo, produtoId: d.produtoId, loteId: d.loteId, quantidade: d.quantidade,
        ...(d.sentido === 'entrada' ? { destinoId: d.centroId } : { origemId: d.centroId }),
        observacao: d.motivo, usuarioId: u.id,
      }),
    );
    await auditar(req, { acao: 'estoque.ajuste', entidade: 'MovimentoEstoque', entidadeId: mov.id, depois: mov });
    return rep.status(201).send(mov);
  });
}
