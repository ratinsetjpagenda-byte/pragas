import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { contexto } from '../../plugins/auth.js';
import { auditar } from '../../lib/auditoria.js';
import { ErroNaoEncontrado } from '../../lib/erros.js';

export default async function rotasCatalogo(app: FastifyInstance) {
  app.addHook('preHandler', app.autenticar);
  const gestao = app.exigirPapel('ADMIN', 'RT');

  // Leitura liberada a todos os papéis: o app do técnico precisa dos catálogos.
  app.get('/tipos-servico', async (req) => {
    const u = contexto(req);
    return prisma.tipoServico.findMany({ where: { tenantId: u.tenantId, ativo: true }, orderBy: { nome: 'asc' } });
  });
  app.get('/pragas', async (req) => {
    const u = contexto(req);
    return prisma.praga.findMany({ where: { tenantId: u.tenantId }, orderBy: { nome: 'asc' } });
  });
  app.get('/rotas', async (req) => {
    const u = contexto(req);
    return prisma.rota.findMany({ where: { tenantId: u.tenantId, ativa: true }, orderBy: { nome: 'asc' } });
  });

  const tipoServicoSchema = z.object({
    nome: z.string().min(2).max(80),
    ramo: z.string().min(2).max(60),
    duracaoMin: z.number().int().min(15).max(720),
    garantiaMes: z.number().int().min(0).max(120),
    exigeQR: z.boolean().default(false),
  });
  app.post('/tipos-servico', { preHandler: [gestao] }, async (req, rep) => {
    const u = contexto(req);
    const d = tipoServicoSchema.parse(req.body);
    const t = await prisma.tipoServico.create({ data: { ...d, tenantId: u.tenantId } });
    await auditar(req, { acao: 'catalogo.tipo_servico.criar', entidade: 'TipoServico', entidadeId: t.id });
    return rep.status(201).send(t);
  });
  app.patch('/tipos-servico/:id', { preHandler: [gestao] }, async (req) => {
    const u = contexto(req);
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const d = tipoServicoSchema.partial().extend({ ativo: z.boolean().optional() }).parse(req.body);
    const atual = await prisma.tipoServico.findFirst({ where: { id, tenantId: u.tenantId } });
    if (!atual) throw ErroNaoEncontrado('Tipo de serviço');
    return prisma.tipoServico.update({ where: { id }, data: d });
  });

  app.post('/rotas', { preHandler: [gestao] }, async (req, rep) => {
    const u = contexto(req);
    const d = z.object({ nome: z.string().min(2).max(60), bairros: z.string().max(300).optional() }).parse(req.body);
    return rep.status(201).send(await prisma.rota.create({ data: { ...d, tenantId: u.tenantId } }));
  });
  app.post('/pragas', { preHandler: [gestao] }, async (req, rep) => {
    const u = contexto(req);
    const d = z.object({ nome: z.string().min(2).max(60) }).parse(req.body);
    return rep.status(201).send(await prisma.praga.create({ data: { ...d, tenantId: u.tenantId } }));
  });
}
