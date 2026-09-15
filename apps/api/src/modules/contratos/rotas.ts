import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { contexto } from '../../plugins/auth.js';
import { auditar } from '../../lib/auditoria.js';
import { ErroNaoEncontrado, ErroRegra, ErroValidacao } from '../../lib/erros.js';
import { proximoNumero } from '../os/servico.js';

const MESES_POR_FREQ: Record<string, number> = {
  Mensal: 1, Bimestral: 2, Trimestral: 3, Semestral: 6, Anual: 12,
};

export default async function rotasContratos(app: FastifyInstance) {
  app.addHook('preHandler', app.autenticar);
  app.addHook('preHandler', app.exigirPapel('ADMIN', 'OPERADOR'));

  app.get('/', async (req) => {
    const u = contexto(req);
    return prisma.contrato.findMany({
      where: { tenantId: u.tenantId, deletedAt: null },
      include: {
        cliente: { select: { id: true, nome: true } },
        gestor: { select: { id: true, nome: true } },
        plano: { include: { tipoServico: { select: { nome: true } } } },
      },
      orderBy: { inicio: 'desc' },
    });
  });

  app.get('/:id', async (req) => {
    const u = contexto(req);
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const c = await prisma.contrato.findFirst({
      where: { id, tenantId: u.tenantId, deletedAt: null },
      include: {
        cliente: true,
        gestor: { select: { id: true, nome: true } },
        plano: { include: { tipoServico: true } },
        ordens: {
          where: { deletedAt: null }, orderBy: { dataAgendada: 'desc' },
          select: { id: true, numero: true, dataAgendada: true, status: true, tipoServico: { select: { nome: true } } },
        },
        parcelas: { orderBy: { vencimento: 'desc' } },
      },
    });
    if (!c) throw ErroNaoEncontrado('Contrato');
    return c;
  });

  const planoSchema = z.object({
    tipoServicoId: z.string(),
    frequencia: z.enum(['Mensal', 'Bimestral', 'Trimestral', 'Semestral', 'Anual']),
    diaDoMes: z.number().int().min(1).max(28), // até 28: todo mês tem esse dia
    enderecos: z.string().max(200).optional(),
  });

  app.post('/', async (req, rep) => {
    const u = contexto(req);
    const d = z
      .object({
        clienteId: z.string(),
        gestorId: z.string().optional(),
        dataVenda: z.coerce.date(),
        inicio: z.coerce.date(),
        fim: z.coerce.date(),
        renovacao: z.string().max(40).optional(),
        faturamento: z.enum(['POR_CONTRATO', 'POR_SERVICO']),
        valorMensal: z.number().int().min(0),
        plano: z.array(planoSchema).min(1, 'O contrato precisa de ao menos um serviço no Plano de Ação.'),
      })
      .refine((x) => x.fim > x.inicio, { message: 'O fim da vigência precisa ser depois do início.', path: ['fim'] })
      .parse(req.body);

    const cliente = await prisma.cliente.findFirst({ where: { id: d.clienteId, tenantId: u.tenantId, deletedAt: null } });
    if (!cliente) throw ErroNaoEncontrado('Cliente');

    const tipos = await prisma.tipoServico.count({
      where: { tenantId: u.tenantId, id: { in: d.plano.map((p) => p.tipoServicoId) } },
    });
    if (tipos !== new Set(d.plano.map((p) => p.tipoServicoId)).size) throw ErroValidacao('Tipo de serviço inválido no plano.');

    const meses = Math.max(1, Math.round((d.fim.getTime() - d.inicio.getTime()) / (30.44 * 86_400_000)));

    const contrato = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'ct:' + u.tenantId}))`;
      const qtd = await tx.contrato.count({ where: { tenantId: u.tenantId } });
      return tx.contrato.create({
        data: {
          tenantId: u.tenantId,
          numero: `CT-${d.inicio.getFullYear()}-${String(qtd + 1).padStart(3, '0')}`,
          clienteId: d.clienteId, gestorId: d.gestorId ?? u.id,
          dataVenda: d.dataVenda, inicio: d.inicio, fim: d.fim, renovacao: d.renovacao,
          faturamento: d.faturamento, valorMensal: d.valorMensal, docPendente: true,
          plano: {
            create: d.plano.map((p) => ({
              ...p, previstas: Math.max(1, Math.floor(meses / (MESES_POR_FREQ[p.frequencia] ?? 1))),
            })),
          },
        },
        include: { plano: true },
      });
    });

    if (cliente.prospecto) {
      await prisma.cliente.update({ where: { id: cliente.id }, data: { prospecto: false } });
    }
    await auditar(req, { acao: 'contrato.criar', entidade: 'Contrato', entidadeId: contrato.id, depois: contrato });
    return rep.status(201).send(contrato);
  });

  /**
   * Gera as OS do próximo ciclo a partir do Plano de Ação.
   * Idempotente por mês: rodar duas vezes não duplica agendamento.
   */
  app.post('/:id/gerar-agenda', async (req) => {
    const u = contexto(req);
    const { id } = z.object({ id: z.string() }).parse(req.params);
    const d = z
      .object({
        mesReferencia: z.string().regex(/^\d{4}-\d{2}$/, 'Use o formato AAAA-MM.'),
        tecnicoId: z.string(),
        hora: z.string().regex(/^\d{2}:\d{2}$/).default('08:00'),
      })
      .parse(req.body);

    const c = await prisma.contrato.findFirst({
      where: { id, tenantId: u.tenantId, deletedAt: null },
      include: { plano: { include: { tipoServico: true } }, cliente: { include: { enderecos: { where: { deletedAt: null } } } } },
    });
    if (!c) throw ErroNaoEncontrado('Contrato');
    if (c.situacao !== 'Ativo') throw ErroRegra('Só contratos ativos geram agenda.');

    const tecnico = await prisma.usuario.findFirst({
      where: { id: d.tecnicoId, tenantId: u.tenantId, papel: 'TECNICO', ativo: true },
    });
    if (!tecnico) throw ErroValidacao('Técnico inválido.');

    const endereco = c.cliente.enderecos.find((e) => e.principal) ?? c.cliente.enderecos[0];
    if (!endereco) throw ErroRegra('O cliente do contrato não tem endereço cadastrado.');

    const [ano, mes] = d.mesReferencia.split('-').map(Number) as [number, number];
    const [h, m] = d.hora.split(':').map(Number) as [number, number];

    const criadas: { numero: number; servico: string; data: Date }[] = [];
    const puladas: string[] = [];

    await prisma.$transaction(async (tx) => {
      for (const item of c.plano) {
        // Frequência: só gera no mês que cai no ciclo, contando a partir do início da vigência.
        const mesesDesdeInicio = (ano - c.inicio.getFullYear()) * 12 + (mes - 1 - c.inicio.getMonth());
        const passo = MESES_POR_FREQ[item.frequencia] ?? 1;
        if (mesesDesdeInicio < 0 || mesesDesdeInicio % passo !== 0) {
          puladas.push(`${item.tipoServico.nome}: fora do ciclo ${item.frequencia.toLowerCase()}`);
          continue;
        }

        const data = new Date(ano, mes - 1, item.diaDoMes, h, m);
        if (data > c.fim) { puladas.push(`${item.tipoServico.nome}: após o fim da vigência`); continue; }

        const inicioMes = new Date(ano, mes - 1, 1);
        const fimMes = new Date(ano, mes, 0, 23, 59, 59);
        const jaExiste = await tx.ordemServico.findFirst({
          where: {
            tenantId: u.tenantId, contratoId: c.id, tipoServicoId: item.tipoServicoId,
            dataAgendada: { gte: inicioMes, lte: fimMes }, deletedAt: null,
          },
        });
        if (jaExiste) { puladas.push(`${item.tipoServico.nome}: já agendado neste mês (#${jaExiste.numero})`); continue; }

        const numero = await proximoNumero(tx, u.tenantId);
        await tx.ordemServico.create({
          data: {
            tenantId: u.tenantId, numero, clienteId: c.clienteId, enderecoId: endereco.id,
            contratoId: c.id, tipoServicoId: item.tipoServicoId, rotaId: endereco.rotaId,
            tecnicoId: tecnico.id, dataAgendada: data, duracaoMin: item.tipoServico.duracaoMin,
            garantiaMeses: item.tipoServico.garantiaMes, confirmacao: 'CONFIRMADO_EMAIL',
            // Faturado pelo contrato: a OS não gera cobrança própria, a mensalidade cobre.
            valor: c.faturamento === 'POR_SERVICO' ? item.tipoServico.valorBase : 0,
            formaPagamento: c.faturamento === 'POR_SERVICO' ? 'BOLETO' : 'SEM_FATURAMENTO',
          },
        });
        criadas.push({ numero, servico: item.tipoServico.nome, data });
      }
    });

    await auditar(req, { acao: 'contrato.gerar_agenda', entidade: 'Contrato', entidadeId: c.id, depois: { criadas, puladas } });
    return { criadas, puladas };
  });
}
