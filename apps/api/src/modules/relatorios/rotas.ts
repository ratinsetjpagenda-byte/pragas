import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { contexto } from '../../plugins/auth.js';

export default async function rotasRelatorios(app: FastifyInstance) {
  app.addHook('preHandler', app.autenticar);
  app.addHook('preHandler', app.exigirPapel('ADMIN', 'OPERADOR', 'RT'));

  /**
   * Indicadores do painel do dia.
   *
   * Num CRM o painel responde "como está o relacionamento", não "quanto entrou":
   * a operação do dia, quem ainda não confirmou a visita
   * e o funil de prospectos.
   */
  app.get('/painel', async (req) => {
    const u = contexto(req);
    const ini = new Date(); ini.setHours(0, 0, 0, 0);
    const fim = new Date(); fim.setHours(23, 59, 59, 999);

    const [doDia, naoConfirmadas, porTecnico, prospectos, clientesAtivos] =
      await Promise.all([
        prisma.ordemServico.groupBy({
          by: ['status'],
          where: { tenantId: u.tenantId, dataAgendada: { gte: ini, lte: fim }, deletedAt: null },
          _count: true,
        }),
        prisma.ordemServico.count({
          where: {
            tenantId: u.tenantId, dataAgendada: { gte: ini, lte: fim },
            status: 'AGENDADO', confirmacao: 'NAO_CONFIRMADO', deletedAt: null,
          },
        }),
        prisma.ordemServico.groupBy({
          by: ['tecnicoId', 'status'],
          where: { tenantId: u.tenantId, dataAgendada: { gte: ini, lte: fim }, deletedAt: null },
          _count: true,
        }),
        prisma.cliente.count({ where: { tenantId: u.tenantId, prospecto: true, deletedAt: null } }),
        prisma.cliente.count({ where: { tenantId: u.tenantId, prospecto: false, ativo: true, deletedAt: null } }),
      ]);

    const total = doDia.reduce((s, g) => s + g._count, 0);
    const concluidas = doDia.find((g) => g.status === 'CONCLUIDO');

    return {
      atendimentosHoje: total,
      concluidosHoje: concluidas?._count ?? 0,
      naoConfirmadasHoje: naoConfirmadas,
      prospectos,
      clientesAtivos,
      porTecnico,
    };
  });

  /** Garantias vencendo nos próximos N dias — oportunidade de renovação. */
  app.get('/garantias', async (req) => {
    const u = contexto(req);
    const { dias } = z.object({ dias: z.coerce.number().int().min(1).max(365).default(30) }).parse(req.query);
    const executadas = await prisma.ordemServico.findMany({
      where: { tenantId: u.tenantId, execucao: 'EXECUTADO', deletedAt: null, garantiaMeses: { gt: 0 } },
      select: {
        id: true, numero: true, checkoutEm: true, dataAgendada: true, garantiaMeses: true,
        cliente: { select: { id: true, nome: true } }, tipoServico: { select: { nome: true } },
      },
    });
    const limite = Date.now() + dias * 86_400_000;
    return executadas
      .map((o) => {
        const base = o.checkoutEm ?? o.dataAgendada;
        const vence = new Date(base); vence.setMonth(vence.getMonth() + o.garantiaMeses);
        return { ...o, venceEm: vence, diasRestantes: Math.ceil((vence.getTime() - Date.now()) / 86_400_000) };
      })
      .filter((g) => g.venceEm.getTime() <= limite)
      .sort((a, b) => a.venceEm.getTime() - b.venceEm.getTime());
  });
}
