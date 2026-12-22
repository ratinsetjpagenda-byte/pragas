import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { contexto } from '../../plugins/auth.js';
import { auditar } from '../../lib/auditoria.js';
import { ErroNaoEncontrado, ErroRegra, ErroValidacao } from '../../lib/erros.js';
import {
  carregarOS,
  conflitosDoTecnico,
  exigirStatus,
  exigirOrigemRatinset,
  proximoNumero,
} from './servico.js';

const id = z.object({ id: z.string().min(1) });

const listarSchema = z.object({
  de: z.coerce.date().optional(),
  ate: z.coerce.date().optional(),
  tecnicoId: z.string().optional(),
  clienteId: z.string().optional(),
  status: z.enum(['AGENDADO', 'EM_ANDAMENTO', 'CONCLUIDO', 'NAO_EXECUTADO', 'CANCELADO']).optional(),
  q: z.string().max(100).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  porPagina: z.coerce.number().int().min(1).max(200).default(50),
});

const agendarSchema = z.object({
  tipoAgenda: z.enum(['SERVICO', 'VISITA', 'ATIVIDADE_LIVRE', 'RESERVA']).default('SERVICO'),
  clienteId: z.string().min(1),
  enderecoId: z.string().min(1),
  tipoServicoId: z.string().min(1),
  tecnicoId: z.string().min(1),
  dataAgendada: z.coerce.date(),
  duracaoMin: z.number().int().min(15).max(720).optional(),
  confirmacao: z.enum(['NAO_CONFIRMADO', 'CONFIRMADO_MANUAL', 'CONFIRMADO_EMAIL']).default('NAO_CONFIRMADO'),
  pragaIds: z.array(z.string()).max(30).default([]),
  observacoes: z.string().max(2000).optional(),
  ignorarConflito: z.boolean().default(false),
});

type UsuarioReq = ReturnType<typeof contexto>;

/** O que a tela mostra de uma OS do Benu: o que não cabe nos nossos campos. */
function resumoBenu(benuId: number | null, dados: unknown) {
  if (benuId == null) return null;
  const os = ((dados as { os?: Record<string, unknown> } | null)?.os ?? {}) as Record<string, unknown>;
  const lista = <T,>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []);
  return {
    numero: benuId,
    reagendamentos: typeof os.qtReagentamentos === 'number' ? os.qtReagentamentos : null,
    // A OS do Benu pode ter mais de um técnico e de um serviço; aqui guardamos o primeiro.
    tecnicos: lista<{ nmEmpregado?: string }>(os.empregadosTecnicos).map((t) => t.nmEmpregado ?? '').filter(Boolean),
    servicos: lista<{ nmServico?: string }>(os.tipoServicos).map((t) => t.nmServico ?? '').filter(Boolean),
    vendedor: typeof os.nmEmpregadoVendedor === 'string' ? os.nmEmpregadoVendedor : null,
  };
}

/**
 * Formato ÚNICO de resposta da OS — usado pela consulta e por todas as ações.
 */
async function responderOS(u: UsuarioReq, osId: string) {
  const os = await carregarOS(u, osId);
  // A cópia crua do Benu fica no banco; a tela só precisa de um resumo.
  const { benuDados, ...resto } = os;
  return { ...resto, benu: resumoBenu(os.benuId, benuDados) };
}

export default async function rotasOS(app: FastifyInstance) {
  app.addHook('preHandler', app.autenticar);

  const escritorio = app.exigirPapel('ADMIN', 'OPERADOR');

  // ─── LISTAGEM ────────────────────────────────────────────────
  app.get('/', async (req) => {
    const u = contexto(req);
    const f = listarSchema.parse(req.query);

    const where = {
      tenantId: u.tenantId,
      deletedAt: null,
      // Técnico nunca vê a agenda dos outros, independente do filtro enviado.
      ...(u.papel === 'TECNICO' ? { tecnicoId: u.id } : f.tecnicoId ? { tecnicoId: f.tecnicoId } : {}),
      ...(f.clienteId ? { clienteId: f.clienteId } : {}),
      ...(f.status ? { status: f.status } : {}),
      ...(f.de || f.ate ? { dataAgendada: { gte: f.de, lte: f.ate } } : {}),
      ...(f.q
        ? {
            OR: [
              { cliente: { nome: { contains: f.q, mode: 'insensitive' as const } } },
              { cliente: { documento: { contains: f.q } } },
              ...(/^\d+$/.test(f.q) ? [{ numero: Number(f.q) }] : []),
            ],
          }
        : {}),
    };

    const [total, itens] = await prisma.$transaction([
      prisma.ordemServico.count({ where }),
      prisma.ordemServico.findMany({
        where,
        orderBy: { dataAgendada: 'asc' },
        skip: (f.pagina - 1) * f.porPagina,
        take: f.porPagina,
        select: {
          id: true, numero: true, tipoAgenda: true, dataAgendada: true, duracaoMin: true,
          status: true, execucao: true, confirmacao: true, origem: true,
          cliente: { select: { id: true, nome: true } },
          endereco: { select: { logradouro: true, numero: true, bairro: true, lat: true, lng: true } },
          tipoServico: { select: { id: true, nome: true } },
          tecnico: { select: { id: true, nome: true } },
        },
      }),
    ]);

    return { total, pagina: f.pagina, porPagina: f.porPagina, itens };
  });

  app.get('/:id', async (req) => {
    const u = contexto(req);
    const { id: osId } = id.parse(req.params);
    return responderOS(u, osId);
  });

  // ─── AGENDAR = CRIAR A OS ────────────────────────────────────
  app.post('/', { preHandler: [escritorio] }, async (req, rep) => {
    const u = contexto(req);
    const d = agendarSchema.parse(req.body);

    // Todas as referências precisam ser deste tenant. Sem essa checagem,
    // um id de outra empresa passaria direto pela chave estrangeira.
    const [cliente, endereco, tipo, tecnico, empresa] = await Promise.all([
      prisma.cliente.findFirst({ where: { id: d.clienteId, tenantId: u.tenantId, deletedAt: null } }),
      prisma.endereco.findFirst({ where: { id: d.enderecoId, clienteId: d.clienteId, deletedAt: null } }),
      prisma.tipoServico.findFirst({ where: { id: d.tipoServicoId, tenantId: u.tenantId, ativo: true } }),
      prisma.usuario.findFirst({
        where: { id: d.tecnicoId, tenantId: u.tenantId, papel: 'TECNICO', ativo: true, deletedAt: null },
      }),
      prisma.tenant.findUniqueOrThrow({ where: { id: u.tenantId }, select: { responsavelTecnicoId: true } }),
    ]);
    if (!cliente) throw ErroNaoEncontrado('Cliente');
    if (!endereco) throw ErroValidacao('O endereço não pertence a este cliente.');
    if (!tipo) throw ErroNaoEncontrado('Tipo de serviço');
    if (!tecnico) throw ErroValidacao('Técnico inválido ou inativo.');

    const duracao = d.duracaoMin ?? tipo.duracaoMin;
    const conflitos = await conflitosDoTecnico(u.tenantId, d.tecnicoId, d.dataAgendada, duracao);
    if (conflitos.length && !d.ignorarConflito) {
      throw ErroRegra(`${tecnico.nome} já tem atendimento neste horário.`, {
        conflitos: conflitos.map((c) => ({ numero: c.numero, dataAgendada: c.dataAgendada })),
      });
    }

    const os = await prisma.$transaction(async (tx) => {
      const numero = await proximoNumero(tx, u.tenantId);
      const criada = await tx.ordemServico.create({
        data: {
          tenantId: u.tenantId,
          numero,
          tipoAgenda: d.tipoAgenda,
          clienteId: d.clienteId,
          enderecoId: d.enderecoId,
          tipoServicoId: d.tipoServicoId,
          rotaId: endereco.rotaId,
          tecnicoId: d.tecnicoId,
          responsavelTecnicoId: empresa.responsavelTecnicoId,
          dataAgendada: d.dataAgendada,
          duracaoMin: duracao,
          garantiaMeses: tipo.garantiaMes,
          confirmacao: d.confirmacao,
          observacoes: d.observacoes,
          pragas: { create: d.pragaIds.map((pragaId) => ({ pragaId })) },
        },
      });
      return criada;
    });

    await auditar(req, { acao: 'os.agendar', entidade: 'OrdemServico', entidadeId: os.id, depois: os });
    req.log.info({ osId: os.id, numero: os.numero }, 'OS criada');

    return rep.status(201).send(await responderOS(u, os.id));
  });

  // ─── REAGENDAR (arrastar na agenda) ──────────────────────────
  app.patch('/:id/reagendar', { preHandler: [escritorio] }, async (req) => {
    const u = contexto(req);
    const { id: osId } = id.parse(req.params);
    const d = z
      .object({ dataAgendada: z.coerce.date(), tecnicoId: z.string().optional(), ignorarConflito: z.boolean().default(false) })
      .parse(req.body);

    const os = await carregarOS(u, osId);
    exigirOrigemRatinset(os.origem, 'reagendar');
    exigirStatus(os.status, ['AGENDADO'], 'reagendar');

    const tecnicoId = d.tecnicoId ?? os.tecnicoId;
    if (d.tecnicoId) {
      const t = await prisma.usuario.findFirst({ where: { id: tecnicoId, tenantId: u.tenantId, papel: 'TECNICO', ativo: true } });
      if (!t) throw ErroValidacao('Técnico inválido.');
    }

    const conflitos = await conflitosDoTecnico(u.tenantId, tecnicoId, d.dataAgendada, os.duracaoMin, os.id);
    if (conflitos.length && !d.ignorarConflito) {
      throw ErroRegra('O técnico já tem atendimento neste horário.', {
        conflitos: conflitos.map((c) => ({ numero: c.numero, dataAgendada: c.dataAgendada })),
      });
    }

    const atualizada = await prisma.ordemServico.update({
      where: { id: os.id },
      // Mudou data ou técnico: o cliente precisa reconfirmar.
      data: { dataAgendada: d.dataAgendada, tecnicoId, confirmacao: 'NAO_CONFIRMADO' },
    });
    await auditar(req, {
      acao: 'os.reagendar', entidade: 'OrdemServico', entidadeId: os.id,
      antes: { dataAgendada: os.dataAgendada, tecnicoId: os.tecnicoId },
      depois: { dataAgendada: atualizada.dataAgendada, tecnicoId },
    });
    return responderOS(u, os.id);
  });

  app.patch('/:id/confirmacao', { preHandler: [escritorio] }, async (req) => {
    const u = contexto(req);
    const { id: osId } = id.parse(req.params);
    const { confirmacao } = z
      .object({ confirmacao: z.enum(['NAO_CONFIRMADO', 'CONFIRMADO_MANUAL', 'CONFIRMADO_EMAIL']) })
      .parse(req.body);
    const os = await carregarOS(u, osId);
    await prisma.ordemServico.update({ where: { id: os.id }, data: { confirmacao } });
    return responderOS(u, os.id);
  });

  app.post('/:id/cancelar', { preHandler: [escritorio] }, async (req) => {
    const u = contexto(req);
    const { id: osId } = id.parse(req.params);
    const { motivo } = z.object({ motivo: z.string().min(3).max(300) }).parse(req.body);
    const os = await carregarOS(u, osId);
    exigirOrigemRatinset(os.origem, 'cancelar');
    exigirStatus(os.status, ['AGENDADO'], 'cancelar');

    await prisma.ordemServico.update({
      where: { id: os.id },
      data: { status: 'CANCELADO', motivoNaoExecucao: motivo },
    });
    await auditar(req, { acao: 'os.cancelar', entidade: 'OrdemServico', entidadeId: os.id, depois: { motivo } });
    return responderOS(u, os.id);
  });

}
