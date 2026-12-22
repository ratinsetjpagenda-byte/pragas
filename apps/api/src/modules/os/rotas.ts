import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { contexto } from '../../plugins/auth.js';
import { auditar } from '../../lib/auditoria.js';
import { conferirPresenca } from '../../lib/geo.js';
import { ErroNaoEncontrado, ErroRegra, ErroValidacao } from '../../lib/erros.js';
import {
  carregarOS,
  conflitosDoTecnico,
  exigirStatus,
  exigirOrigemRatinset,
  pendenciasParaConcluir,
  proximoNumero,
} from './servico.js';

const id = z.object({ id: z.string().min(1) });
const coords = { lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional() };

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
  contratoId: z.string().optional(),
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
 * Antes, as ações devolviam um formato menor: o app de campo substituía os dados
 * e quebrava ao ler pontosDoLocal/pendencias.
 */
async function responderOS(u: UsuarioReq, osId: string) {
  const os = await carregarOS(u, osId);
  const pontosDoLocal = os.tipoServico.exigeQR
    ? await prisma.pontoQR.findMany({
        where: { enderecoId: os.enderecoId, ativo: true, deletedAt: null },
        orderBy: { codigo: 'asc' },
      })
    : [];
  const pendencias = os.status === 'EM_ANDAMENTO' && os.origem === 'RATINSET' ? await pendenciasParaConcluir(os.id) : [];
  // A cópia crua do Benu fica no banco; a tela só precisa de um resumo.
  const { benuDados, ...resto } = os;
  return { ...resto, pontosDoLocal, pendencias, benu: resumoBenu(os.benuId, benuDados) };
}

export default async function rotasOS(app: FastifyInstance) {
  app.addHook('preHandler', app.autenticar);

  const escritorio = app.exigirPapel('ADMIN', 'OPERADOR');
  const campo = app.exigirPapel('ADMIN', 'TECNICO', 'RT');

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
          tipoServico: { select: { id: true, nome: true, exigeQR: true } },
          tecnico: { select: { id: true, nome: true } },
          contrato: { select: { numero: true } },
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

    let contrato = null;
    if (d.contratoId) {
      contrato = await prisma.contrato.findFirst({
        where: { id: d.contratoId, tenantId: u.tenantId, clienteId: d.clienteId, deletedAt: null },
      });
      if (!contrato) throw ErroValidacao('O contrato não pertence a este cliente.');
    }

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
          contratoId: d.contratoId,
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

  // ─── CAMPO: CHECK-IN ─────────────────────────────────────────
  app.post('/:id/checkin', { preHandler: [campo] }, async (req) => {
    const u = contexto(req);
    const { id: osId } = id.parse(req.params);
    const g = z.object(coords).parse(req.body ?? {});

    const os = await carregarOS(u, osId);
    exigirOrigemRatinset(os.origem, 'fazer o check-in');
    exigirStatus(os.status, ['AGENDADO'], 'fazer check-in em');
    conferirPresenca(os.endereco, g);

    await prisma.ordemServico.update({
      where: { id: os.id },
      data: { status: 'EM_ANDAMENTO', checkinEm: new Date(), checkinLat: g.lat, checkinLng: g.lng },
    });
    await auditar(req, { acao: 'os.checkin', entidade: 'OrdemServico', entidadeId: os.id, depois: g });
    return responderOS(u, os.id);
  });

  // ─── CAMPO: LEITURA DO QR DO PONTO ───────────────────────────
  app.post('/:id/leituras', { preHandler: [campo] }, async (req, rep) => {
    const u = contexto(req);
    const { id: osId } = id.parse(req.params);
    const d = z
      .object({
        codigoQR: z.string().min(1).max(120),
        manual: z.boolean().default(false),
        condicao: z.enum(['Intacta', 'Consumo parcial', 'Consumo total', 'Violada', 'Ausente', 'Substituída']),
        acao: z.string().min(1).max(80),
        observacao: z.string().max(500).optional(),
        ...coords,
      })
      .parse(req.body);

    const os = await carregarOS(u, osId);
    exigirOrigemRatinset(os.origem, 'registrar os pontos');
    exigirStatus(os.status, ['EM_ANDAMENTO'], 'registrar ponto em');

    const ponto = await prisma.pontoQR.findFirst({
      where: { tenantId: u.tenantId, codigoQR: d.codigoQR, ativo: true, deletedAt: null },
    });
    // QR de outro local é recusado: impede escanear foto da etiqueta de outro cliente.
    if (!ponto || ponto.enderecoId !== os.enderecoId) {
      throw ErroRegra('Este QR não pertence ao endereço desta OS.');
    }

    const distancia = conferirPresenca(os.endereco, d);

    const leitura = await prisma.oSLeitura.upsert({
      where: { ordemId_pontoId: { ordemId: os.id, pontoId: ponto.id } },
      create: {
        ordemId: os.id, pontoId: ponto.id, condicao: d.condicao, acao: d.acao,
        observacao: d.observacao, lat: d.lat, lng: d.lng, distanciaM: distancia, manual: d.manual,
      },
      update: {
        lidoEm: new Date(), condicao: d.condicao, acao: d.acao,
        observacao: d.observacao, lat: d.lat, lng: d.lng, distanciaM: distancia, manual: d.manual,
      },
    });
    await auditar(req, { acao: 'os.leitura_qr', entidade: 'OrdemServico', entidadeId: os.id, depois: leitura });
    return rep.status(201).send(await responderOS(u, os.id));
  });

  // ─── CAMPO: ASSINATURA ───────────────────────────────────────
  app.post('/:id/assinatura', { preHandler: [campo] }, async (req) => {
    const u = contexto(req);
    const { id: osId } = id.parse(req.params);
    const d = z.object({
      nome: z.string().trim().min(2).max(120),
      documento: z.string().max(20).optional(),
      // O traço feito no dedo, no celular do técnico. É a prova de que o
      // cliente aceitou o serviço: sem imagem a assinatura não vale.
      imagem: z.string().regex(/^data:image\/png;base64,[A-Za-z0-9+/=]{100,}$/, 'Assinatura inválida.').max(400_000),
    }).parse(req.body);
    const os = await carregarOS(u, osId);
    exigirOrigemRatinset(os.origem, 'colher a assinatura');
    exigirStatus(os.status, ['EM_ANDAMENTO'], 'coletar assinatura em');
    await prisma.ordemServico.update({
      where: { id: os.id },
      data: { assinaturaNome: d.nome, assinaturaImagem: d.imagem, assinaturaEm: new Date() },
    });
    return responderOS(u, os.id);
  });

  // ─── CAMPO: CONCLUIR ─────────────────────────────────────────
  app.post('/:id/concluir', { preHandler: [campo] }, async (req) => {
    const u = contexto(req);
    const { id: osId } = id.parse(req.params);
    const d = z.object({ verificacoes: z.string().max(4000).optional() }).parse(req.body ?? {});

    const os = await carregarOS(u, osId);
    exigirOrigemRatinset(os.origem, 'concluir');
    exigirStatus(os.status, ['EM_ANDAMENTO'], 'concluir');

    const faltas = await pendenciasParaConcluir(os.id);
    if (faltas.length) {
      throw ErroRegra('Ainda falta concluir alguns itens antes de fechar a OS.', { pendencias: faltas });
    }

    await prisma.$transaction(async (tx) => {
      await tx.ordemServico.update({
        where: { id: os.id },
        data: { status: 'CONCLUIDO', execucao: 'EXECUTADO', checkoutEm: new Date(), verificacoes: d.verificacoes },
      });
      // Execução conta no Plano de Ação do contrato.
      if (os.contratoId) {
        await tx.planoAcaoItem.updateMany({
          where: { contratoId: os.contratoId, tipoServicoId: os.tipoServicoId },
          data: { executadas: { increment: 1 } },
        });
      }
    });

    await auditar(req, { acao: 'os.concluir', entidade: 'OrdemServico', entidadeId: os.id });
    req.log.info({ osId: os.id, numero: os.numero }, 'OS concluída');
    return responderOS(u, os.id);
  });

  app.post('/:id/nao-executar', { preHandler: [campo] }, async (req) => {
    const u = contexto(req);
    const { id: osId } = id.parse(req.params);
    const { motivo } = z.object({ motivo: z.string().min(3).max(300) }).parse(req.body);
    const os = await carregarOS(u, osId);
    exigirOrigemRatinset(os.origem, 'marcar como não executada');
    exigirStatus(os.status, ['AGENDADO', 'EM_ANDAMENTO'], 'marcar como não executada');

    await prisma.ordemServico.update({
      where: { id: os.id },
      data: { status: 'NAO_EXECUTADO', execucao: 'NAO_EXECUTADO', motivoNaoExecucao: motivo, checkoutEm: new Date() },
    });
    await auditar(req, { acao: 'os.nao_executar', entidade: 'OrdemServico', entidadeId: os.id, depois: { motivo } });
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

  app.get('/:id/pendencias', async (req) => {
    const u = contexto(req);
    const { id: osId } = id.parse(req.params);
    const os = await carregarOS(u, osId);
    return { pendencias: await pendenciasParaConcluir(os.id) };
  });

}
