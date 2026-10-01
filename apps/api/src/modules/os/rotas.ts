import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { contexto } from '../../plugins/auth.js';
import { auditar } from '../../lib/auditoria.js';
import { conferirPresenca } from '../../lib/geo.js';
import { ErroNaoEncontrado, ErroRegra, ErroValidacao } from '../../lib/erros.js';
import { movimentar } from '../estoque/servico.js';
import {
  carregarOS,
  conflitosDoTecnico,
  exigirStatus,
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
  valorCentavos: z.number().int().min(0).optional(),
  formaPagamento: z.enum(['PIX', 'BOLETO']).default('PIX'),
  parcelas: z.number().int().min(1).max(12).default(1),
  confirmacao: z.enum(['NAO_CONFIRMADO', 'CONFIRMADO_MANUAL', 'CONFIRMADO_EMAIL']).default('NAO_CONFIRMADO'),
  pragaIds: z.array(z.string()).max(30).default([]),
  observacoes: z.string().max(2000).optional(),
  ignorarConflito: z.boolean().default(false),
});

type UsuarioReq = ReturnType<typeof contexto>;

/**
 * Formato ÚNICO de resposta da OS — usado pela consulta e por todas as ações.
 * Antes, as ações devolviam um formato menor: o app de campo substituía os dados
 * e quebrava ao ler pontosDoLocal/pendencias, e o técnico recebia valores que a
 * consulta escondia dele.
 */
async function responderOS(u: UsuarioReq, osId: string) {
  const os = await carregarOS(u, osId);
  const pontosDoLocal = os.tipoServico.exigeQR
    ? await prisma.pontoQR.findMany({
        where: { enderecoId: os.enderecoId, ativo: true, deletedAt: null },
        orderBy: { codigo: 'asc' },
      })
    : [];
  const pendencias = os.status === 'EM_ANDAMENTO' ? await pendenciasParaConcluir(os.id) : [];
  // Técnico não recebe valores (decisão pendente E30 com o cliente — padrão conservador).
  const { valor, parcelas, ...resto } = os;
  return u.papel === 'TECNICO'
    ? { ...resto, pontosDoLocal, pendencias }
    : { ...resto, valor, parcelas, pontosDoLocal, pendencias };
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
          status: true, execucao: true, confirmacao: true, formaPagamento: true,
          // Técnico não precisa ver valor na lista (decisão pendente E30 — padrão conservador).
          valor: u.papel !== 'TECNICO',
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

    // Não se cobra pela OS quando ela não é serviço (visita, reserva),
    // quando o serviço já está pago pela mensalidade do contrato,
    // ou quando quem agendou digitou valor zero de propósito.
    const peloContrato = contrato?.faturamento === 'POR_CONTRATO';
    const semCobranca = d.tipoAgenda !== 'SERVICO' || peloContrato || d.valorCentavos === 0;
    if (!semCobranca && d.valorCentavos === undefined) {
      throw ErroValidacao('Informe o valor do serviço — o catálogo não tem mais preço de tabela.');
    }
    const valor = semCobranca ? 0 : d.valorCentavos ?? 0;
    const forma = semCobranca ? 'SEM_FATURAMENTO' : d.formaPagamento;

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
          valor,
          formaPagamento: forma,
          parcelasQtd: d.parcelas,
          observacoes: d.observacoes,
          pragas: { create: d.pragaIds.map((pragaId) => ({ pragaId })) },
        },
      });

      // Parcelas nascem com a OS. Divisão em centavos: a sobra vai na primeira,
      // para a soma bater exatamente com o valor.
      if (valor > 0) {
        const base = Math.floor(valor / d.parcelas);
        const sobra = valor - base * d.parcelas;
        for (let i = 0; i < d.parcelas; i++) {
          const venc = new Date(d.dataAgendada);
          venc.setMonth(venc.getMonth() + i);
          await tx.parcela.create({
            data: {
              tenantId: u.tenantId,
              ordemId: criada.id,
              contratoId: d.contratoId,
              clienteId: d.clienteId,
              numero: `${i + 1}/${d.parcelas}`,
              vencimento: venc,
              valor: base + (i === 0 ? sobra : 0),
              forma,
            },
          });
        }
      }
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
    exigirStatus(os.status, ['AGENDADO'], 'fazer check-in em');
    conferirPresenca(os.endereco, g);

    await prisma.ordemServico.update({
      where: { id: os.id },
      data: { status: 'EM_ANDAMENTO', checkinEm: new Date(), checkinLat: g.lat, checkinLng: g.lng },
    });
    await auditar(req, { acao: 'os.checkin', entidade: 'OrdemServico', entidadeId: os.id, depois: g });
    return responderOS(u, os.id);
  });

  // ─── CAMPO: PRODUTO APLICADO ─────────────────────────────────
  /**
   * Lança o produto e baixa do estoque do veículo do técnico, na mesma transação.
   * Se o produto exige QR, o código lido tem que ser o do lote informado
   * e a leitura tem que acontecer no local — é a prova da ida.
   */
  app.post('/:id/produtos', { preHandler: [campo] }, async (req, rep) => {
    const u = contexto(req);
    const { id: osId } = id.parse(req.params);
    const d = z
      .object({
        loteId: z.string().optional(),
        codigoQR: z.string().max(120).optional(), // quando vem da câmera, o lote é resolvido pelo QR
        manual: z.boolean().default(false),       // código digitado (etiqueta danificada)
        quantidade: z.number().int().positive().max(10_000_00),
        dose: z.string().max(80).optional(),
        diluente: z.string().max(80).optional(),
        equipamentoId: z.string().optional(),
        ...coords,
      })
      .refine((x) => x.loteId || x.codigoQR, { message: 'Informe o lote ou escaneie o QR.' })
      .parse(req.body);

    const os = await carregarOS(u, osId);
    exigirStatus(os.status, ['EM_ANDAMENTO'], 'lançar produto em');

    const lote = await prisma.lote.findFirst({
      where: {
        tenantId: u.tenantId,
        ...(d.codigoQR ? { codigoQR: d.codigoQR } : { id: d.loteId }),
      },
      include: { produto: true },
    });
    if (!lote) {
      throw ErroValidacao(d.codigoQR ? 'Este QR não corresponde a nenhum lote cadastrado.' : 'Lote não encontrado.');
    }
    if (d.codigoQR && d.loteId && d.loteId !== lote.id) {
      throw ErroRegra('O QR escaneado não é do lote selecionado. Confira o frasco.');
    }
    if (lote.validade && lote.validade < new Date()) {
      throw ErroRegra(`O lote ${lote.codigo} está vencido desde ${lote.validade.toLocaleDateString('pt-BR')}.`);
    }

    // Produto controlado sem leitura de QR não entra.
    let distancia: number | null = null;
    const lidoPorQR = Boolean(d.codigoQR);
    if (lote.produto.exigeQR) {
      if (!lidoPorQR) {
        throw ErroRegra(`${lote.produto.nome} é controlado: escaneie o QR do lote no local para lançar.`);
      }
      distancia = conferirPresenca(os.endereco, d);
    }

    // O técnico da OS consome do veículo dele, não de quem estiver logado (ex.: admin).
    const veiculo = await prisma.centroEstoque.findFirst({
      where: { tenantId: u.tenantId, responsavelId: os.tecnicoId, tipo: 'VEICULO', ativo: true },
    });
    if (!veiculo) throw ErroRegra('Este técnico não tem veículo de estoque cadastrado.');

    const aplicado = await prisma.$transaction(async (tx) => {
      await movimentar(tx, {
        tenantId: u.tenantId, tipo: 'CONSUMO', produtoId: lote.produtoId, loteId: lote.id,
        quantidade: d.quantidade, origemId: veiculo.id, ordemId: os.id, usuarioId: u.id,
      });
      return tx.oSProduto.create({
        data: {
          ordemId: os.id, produtoId: lote.produtoId, loteId: lote.id, quantidade: d.quantidade,
          dose: d.dose ?? lote.produto.dosePadrao, diluente: d.diluente ?? lote.produto.diluentePadrao,
          equipamentoId: d.equipamentoId,
          ...(lidoPorQR ? { qrLidoEm: new Date(), qrLat: d.lat, qrLng: d.lng, qrDistanciaM: distancia, qrManual: d.manual } : {}),
        },
      });
    });

    await auditar(req, { acao: 'os.produto', entidade: 'OrdemServico', entidadeId: os.id, depois: aplicado });
    return rep.status(201).send(await responderOS(u, os.id));
  });

  app.delete('/:id/produtos/:produtoOsId', { preHandler: [campo] }, async (req) => {
    const u = contexto(req);
    const p = z.object({ id: z.string(), produtoOsId: z.string() }).parse(req.params);
    const os = await carregarOS(u, p.id);
    exigirStatus(os.status, ['EM_ANDAMENTO'], 'remover produto de');

    const item = os.produtos.find((x) => x.id === p.produtoOsId);
    if (!item) throw ErroNaoEncontrado('Produto lançado');

    const veiculo = await prisma.centroEstoque.findFirstOrThrow({
      where: { tenantId: u.tenantId, responsavelId: os.tecnicoId, tipo: 'VEICULO' },
    });

    // Desfazer lançamento devolve ao carro — o estoque não pode "sumir".
    await prisma.$transaction(async (tx) => {
      await movimentar(tx, {
        tenantId: u.tenantId, tipo: 'AJUSTE', produtoId: item.produtoId, loteId: item.loteId,
        quantidade: item.quantidade, destinoId: veiculo.id, ordemId: os.id, usuarioId: u.id,
        observacao: `Estorno de lançamento na OS #${os.numero}`,
      });
      await tx.oSProduto.delete({ where: { id: item.id } });
    });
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
    exigirStatus(os.status, ['EM_ANDAMENTO'], 'concluir');

    const faltas = await pendenciasParaConcluir(os.id);
    if (faltas.length) {
      throw ErroRegra('Ainda falta concluir alguns itens antes de fechar a OS.', { pendencias: faltas });
    }

    const pagoNaHora = os.formaPagamento === 'PIX';

    await prisma.$transaction(async (tx) => {
      await tx.ordemServico.update({
        where: { id: os.id },
        data: { status: 'CONCLUIDO', execucao: 'EXECUTADO', checkoutEm: new Date(), verificacoes: d.verificacoes },
      });
      if (pagoNaHora) {
        await tx.parcela.updateMany({
          where: { ordemId: os.id, estado: 'A_VENCER', numero: { startsWith: '1/' } },
          data: { estado: 'PAGO', pagoEm: new Date() },
        });
      }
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
    exigirStatus(os.status, ['AGENDADO', 'EM_ANDAMENTO'], 'marcar como não executada');

    await prisma.$transaction([
      prisma.ordemServico.update({
        where: { id: os.id },
        data: { status: 'NAO_EXECUTADO', execucao: 'NAO_EXECUTADO', motivoNaoExecucao: motivo, checkoutEm: new Date() },
      }),
      prisma.parcela.updateMany({ where: { ordemId: os.id, estado: 'A_VENCER' }, data: { estado: 'CANCELADO' } }),
    ]);
    await auditar(req, { acao: 'os.nao_executar', entidade: 'OrdemServico', entidadeId: os.id, depois: { motivo } });
    return responderOS(u, os.id);
  });

  app.post('/:id/cancelar', { preHandler: [escritorio] }, async (req) => {
    const u = contexto(req);
    const { id: osId } = id.parse(req.params);
    const { motivo } = z.object({ motivo: z.string().min(3).max(300) }).parse(req.body);
    const os = await carregarOS(u, osId);
    exigirStatus(os.status, ['AGENDADO'], 'cancelar');

    await prisma.$transaction([
      prisma.ordemServico.update({ where: { id: os.id }, data: { status: 'CANCELADO', motivoNaoExecucao: motivo } }),
      prisma.parcela.updateMany({ where: { ordemId: os.id, estado: 'A_VENCER' }, data: { estado: 'CANCELADO' } }),
    ]);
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
