import type { FastifyInstance } from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { env } from '../../env.js';
import { contexto } from '../../plugins/auth.js';
import { auditar } from '../../lib/auditoria.js';
import { ErroApp, ErroNaoEncontrado, ErroRegra } from '../../lib/erros.js';

/** Parcela A_VENCER com vencimento passado vira EM_ATRASO. Barato e idempotente. */
async function atualizarAtrasos(tenantId: string) {
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  await prisma.parcela.updateMany({
    where: { tenantId, estado: 'A_VENCER', vencimento: { lt: hoje } },
    data: { estado: 'EM_ATRASO' },
  });
}

export default async function rotasFinanceiro(app: FastifyInstance) {
  /**
   * Webhook do Asaas. Fica FORA da autenticação por JWT (quem chama é o Asaas),
   * então a proteção é o token compartilhado, comparado em tempo constante.
   */
  app.post(
    '/webhooks/asaas',
    { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } },
    async (req, rep) => {
      const recebido = String(req.headers['asaas-access-token'] ?? '');
      const esperado = env.ASAAS_WEBHOOK_TOKEN ?? '';
      const ok =
        esperado.length > 0 &&
        recebido.length === esperado.length &&
        timingSafeEqual(Buffer.from(recebido), Buffer.from(esperado));
      if (!ok) {
        req.log.warn({ ip: req.ip }, 'webhook asaas com token inválido');
        throw new ErroApp(401, 'WEBHOOK_NAO_AUTORIZADO', 'Token inválido.');
      }

      const evento = z
        .object({
          event: z.string(),
          payment: z.object({ id: z.string(), status: z.string().optional(), paymentDate: z.string().optional() }).optional(),
        })
        .passthrough()
        .parse(req.body);

      // A parcela é quem diz de qual empresa é o aviso: o Asaas não manda tenant.
      const parcela = evento.payment
        ? await prisma.parcela.findFirst({ where: { asaasId: evento.payment.id } })
        : null;

      let resultado = 'IGNORADO';
      let detalhe: string | undefined;

      if (!evento.payment) {
        detalhe = 'Evento sem cobrança.';
      } else if (!parcela) {
        resultado = 'SEM_CORRESPONDENCIA';
        detalhe = 'Nenhuma parcela com este id do Asaas.';
      } else if (['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED'].includes(evento.event)) {
        const r = await prisma.parcela.updateMany({
          where: { id: parcela.id, estado: { not: 'PAGO' } },
          data: { estado: 'PAGO', pagoEm: evento.payment.paymentDate ? new Date(evento.payment.paymentDate) : new Date() },
        });
        // count 0 = reenvio do Asaas sobre uma parcela já baixada. Não é erro.
        resultado = r.count ? 'APLICADO' : 'IGNORADO';
        detalhe = r.count ? `Parcela ${parcela.numero} baixada.` : 'Parcela já estava paga.';
        req.log.info({ asaasId: evento.payment.id, atualizadas: r.count }, 'pagamento confirmado pelo Asaas');
      } else if (evento.event === 'PAYMENT_OVERDUE') {
        const r = await prisma.parcela.updateMany({
          where: { id: parcela.id, estado: 'A_VENCER' },
          data: { estado: 'EM_ATRASO' },
        });
        resultado = r.count ? 'APLICADO' : 'IGNORADO';
        detalhe = r.count ? `Parcela ${parcela.numero} marcada em atraso.` : 'Parcela não estava a vencer.';
      } else {
        detalhe = 'Evento sem tratamento no sistema.';
      }

      // Guardar por último: o histórico registra o que de fato aconteceu.
      await prisma.eventoWebhook.create({
        data: {
          tenantId: parcela?.tenantId,
          evento: evento.event,
          asaasId: evento.payment?.id,
          parcelaId: parcela?.id,
          resultado,
          detalhe,
          payload: evento as object,
        },
      });
      // Responder 200 sempre que o token for válido: o Asaas reenvia em caso de erro.
      return rep.send({ recebido: true });
    },
  );

  // ─── Rotas autenticadas ──────────────────────────────────────
  app.register(async (priv) => {
    priv.addHook('preHandler', priv.autenticar);
    priv.addHook('preHandler', priv.exigirPapel('ADMIN', 'OPERADOR'));

    /** Histórico do que o Asaas avisou — é onde se confere um pagamento contestado. */
    priv.get('/webhooks', async (req) => {
      const u = contexto(req);
      const f = z.object({
        resultado: z.enum(['APLICADO', 'SEM_CORRESPONDENCIA', 'IGNORADO']).optional(),
        parcelaId: z.string().optional(),
        pagina: z.coerce.number().int().min(1).default(1),
        porPagina: z.coerce.number().int().min(1).max(100).default(50),
      }).parse(req.query);

      // Eventos sem dono (cobrança de outra conta) não aparecem para ninguém.
      const where = {
        tenantId: u.tenantId,
        ...(f.resultado ? { resultado: f.resultado } : {}),
        ...(f.parcelaId ? { parcelaId: f.parcelaId } : {}),
      };
      const [total, itens] = await prisma.$transaction([
        prisma.eventoWebhook.count({ where }),
        prisma.eventoWebhook.findMany({
          where,
          orderBy: { recebidoEm: 'desc' },
          skip: (f.pagina - 1) * f.porPagina,
          take: f.porPagina,
          select: {
            id: true, evento: true, asaasId: true, resultado: true, detalhe: true, recebidoEm: true,
            parcela: {
              select: {
                id: true, numero: true, valor: true, vencimento: true, estado: true,
                cliente: { select: { id: true, nome: true } },
                ordem: { select: { id: true, numero: true } },
              },
            },
          },
        }),
      ]);
      return { total, pagina: f.pagina, porPagina: f.porPagina, itens };
    });

    priv.get('/parcelas', async (req) => {
      const u = contexto(req);
      await atualizarAtrasos(u.tenantId);
      const f = z
        .object({
          estado: z.enum(['A_VENCER', 'PAGO', 'EM_ATRASO', 'CANCELADO', 'PREJUIZO', 'SEM_FATURAMENTO']).optional(),
          de: z.coerce.date().optional(),
          ate: z.coerce.date().optional(),
          clienteId: z.string().optional(),
          pagina: z.coerce.number().int().min(1).default(1),
        })
        .parse(req.query);
      const where = {
        tenantId: u.tenantId,
        ...(f.estado ? { estado: f.estado } : {}),
        ...(f.clienteId ? { clienteId: f.clienteId } : {}),
        ...(f.de || f.ate ? { vencimento: { gte: f.de, lte: f.ate } } : {}),
      };
      const [total, itens, somas] = await prisma.$transaction([
        prisma.parcela.count({ where }),
        prisma.parcela.findMany({
          where, orderBy: { vencimento: 'asc' }, skip: (f.pagina - 1) * 50, take: 50,
          include: {
            cliente: { select: { id: true, nome: true } },
            ordem: { select: { id: true, numero: true } },
            contrato: { select: { numero: true } },
          },
        }),
        prisma.parcela.groupBy({ by: ['estado'], where: { tenantId: u.tenantId }, _sum: { valor: true }, _count: true, orderBy: { estado: 'asc' } }),
      ]);
      return { total, itens, resumo: somas };
    });

    priv.get('/inadimplentes', async (req) => {
      const u = contexto(req);
      await atualizarAtrasos(u.tenantId);
      const atrasadas = await prisma.parcela.findMany({
        where: { tenantId: u.tenantId, estado: 'EM_ATRASO' },
        include: { cliente: { select: { id: true, nome: true, telefones: { take: 1 } } } },
        orderBy: { vencimento: 'asc' },
      });
      const porCliente = new Map<string, { cliente: (typeof atrasadas)[number]['cliente']; total: number; parcelas: number; maisAntiga: Date }>();
      for (const p of atrasadas) {
        const atual = porCliente.get(p.clienteId);
        if (atual) { atual.total += p.valor; atual.parcelas++; }
        else porCliente.set(p.clienteId, { cliente: p.cliente, total: p.valor, parcelas: 1, maisAntiga: p.vencimento });
      }
      return [...porCliente.values()].sort((a, b) => b.total - a.total);
    });

    priv.post('/parcelas/:id/baixa', async (req) => {
      const u = contexto(req);
      const { id } = z.object({ id: z.string() }).parse(req.params);
      const d = z.object({ pagoEm: z.coerce.date().default(() => new Date()), observacao: z.string().max(300).optional() }).parse(req.body ?? {});
      const p = await prisma.parcela.findFirst({ where: { id, tenantId: u.tenantId } });
      if (!p) throw ErroNaoEncontrado('Parcela');
      if (p.estado === 'PAGO') throw ErroRegra('Esta parcela já está paga.');
      if (p.estado === 'CANCELADO') throw ErroRegra('Parcela cancelada não pode receber baixa.');

      const depois = await prisma.parcela.update({ where: { id }, data: { estado: 'PAGO', pagoEm: d.pagoEm } });
      // Baixa manual é o ponto mais sensível de controle interno: sempre auditada.
      await auditar(req, { acao: 'financeiro.baixa_manual', entidade: 'Parcela', entidadeId: id, antes: p, depois: { ...depois, observacao: d.observacao } });
      return depois;
    });

    /**
     * Relatório mensal para o contador.
     * A nota fiscal sai por fora (zero NFS-e no Benu desde 2020); o contador
     * precisa da lista do que foi executado e faturado no mês para emitir.
     */
    priv.get('/relatorio-contador', async (req) => {
      const u = contexto(req);
      const { mes } = z.object({ mes: z.string().regex(/^\d{4}-\d{2}$/, 'Use AAAA-MM.') }).parse(req.query);
      const [ano, m] = mes.split('-').map(Number) as [number, number];
      const inicio = new Date(ano, m - 1, 1);
      const fim = new Date(ano, m, 0, 23, 59, 59, 999);

      const os = await prisma.ordemServico.findMany({
        where: { tenantId: u.tenantId, execucao: 'EXECUTADO', checkoutEm: { gte: inicio, lte: fim }, deletedAt: null },
        include: {
          cliente: { select: { nome: true, razaoSocial: true, documento: true, tipo: true } },
          tipoServico: { select: { nome: true } },
          parcelas: { select: { valor: true, estado: true, forma: true, pagoEm: true } },
        },
        orderBy: { checkoutEm: 'asc' },
      });

      const linhas = os.map((o) => ({
        os: o.numero,
        executadoEm: o.checkoutEm,
        tomador: o.cliente.razaoSocial || o.cliente.nome,
        documento: o.cliente.documento,
        tipoPessoa: o.cliente.tipo,
        servico: o.tipoServico.nome,
        valor: o.valor,
        recebido: o.parcelas.filter((p) => p.estado === 'PAGO').reduce((s, p) => s + p.valor, 0),
        forma: o.formaPagamento,
      }));

      return {
        mes,
        totalServicos: linhas.length,
        valorFaturado: linhas.reduce((s, l) => s + l.valor, 0),
        valorRecebido: linhas.reduce((s, l) => s + l.recebido, 0),
        linhas,
      };
    });
  });
}
