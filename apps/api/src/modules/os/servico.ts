import type { Prisma, Papel } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { ErroNaoEncontrado, ErroRegra } from '../../lib/erros.js';

type Usuario = { id: string; tenantId: string; papel: Papel };

export const includeDetalhe = {
  cliente: { include: { contatos: true, telefones: true } },
  endereco: true,
  contrato: { select: { id: true, numero: true } },
  tipoServico: true,
  rota: true,
  tecnico: { select: { id: true, nome: true } },
  responsavelTecnico: { select: { id: true, nome: true, registroCRQ: true } },
  pragas: { include: { praga: true } },
  produtos: { include: { produto: true, lote: true, equipamento: true } },
  leituras: { include: { ponto: true } },
  fotos: true,
  parcelas: true,
} satisfies Prisma.OrdemServicoInclude;

/**
 * Carrega a OS respeitando tenant e papel.
 * Técnico só enxerga as OS dele. Para as dos outros devolvemos 404, não 403:
 * responder "sem permissão" confirmaria que aquela OS existe.
 */
export async function carregarOS(u: Usuario, id: string) {
  const os = await prisma.ordemServico.findFirst({
    where: {
      id,
      tenantId: u.tenantId,
      deletedAt: null,
      ...(u.papel === 'TECNICO' ? { tecnicoId: u.id } : {}),
    },
    include: includeDetalhe,
  });
  if (!os) throw ErroNaoEncontrado('Ordem de serviço');
  return os;
}

/** Próximo número sequencial da OS, sem corrida entre duas criações simultâneas. */
export async function proximoNumero(tx: Prisma.TransactionClient, tenantId: string) {
  // Trava por tenant até o fim da transação. Duas OS criadas no mesmo
  // milissegundo não recebem o mesmo número.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${tenantId}))`;
  const ultimo = await tx.ordemServico.aggregate({ where: { tenantId }, _max: { numero: true } });
  return (ultimo._max.numero ?? 10000) + 1;
}

/** Detecta sobreposição de horário do técnico. */
export async function conflitosDoTecnico(
  tenantId: string,
  tecnicoId: string,
  inicio: Date,
  duracaoMin: number,
  ignorarId?: string,
) {
  const fim = new Date(inicio.getTime() + duracaoMin * 60_000);
  const inicioDia = new Date(inicio); inicioDia.setHours(0, 0, 0, 0);
  const fimDia = new Date(inicio); fimDia.setHours(23, 59, 59, 999);

  const doDia = await prisma.ordemServico.findMany({
    where: {
      tenantId, tecnicoId, deletedAt: null,
      id: ignorarId ? { not: ignorarId } : undefined,
      status: { in: ['AGENDADO', 'EM_ANDAMENTO'] },
      dataAgendada: { gte: inicioDia, lte: fimDia },
    },
    select: { id: true, numero: true, dataAgendada: true, duracaoMin: true },
  });

  return doDia.filter((o) => {
    const oFim = new Date(o.dataAgendada.getTime() + o.duracaoMin * 60_000);
    return o.dataAgendada < fim && oFim > inicio;
  });
}

/**
 * O que ainda impede a OS de ser concluída.
 * Mesma função usada pela API (para bloquear) e pelo app (para mostrar a lista do que falta).
 */
export async function pendenciasParaConcluir(osId: string) {
  const os = await prisma.ordemServico.findUniqueOrThrow({
    where: { id: osId },
    include: { tipoServico: true, produtos: { include: { produto: true } }, leituras: true },
  });

  const faltas: string[] = [];

  if (!os.checkinEm) faltas.push('Fazer o check-in no local.');

  if (os.tipoAgenda === 'SERVICO' && os.produtos.length === 0) {
    faltas.push('Lançar ao menos um produto aplicado, com lote.');
  }

  // Produto controlado precisa ter o QR do lote lido no local.
  const semQR = os.produtos.filter((p) => p.produto.exigeQR && !p.qrLidoEm);
  if (semQR.length) {
    faltas.push(`Escanear o QR de: ${semQR.map((p) => p.produto.nome).join(', ')}.`);
  }

  // Serviço com pontos fixos: todos os pontos ativos do endereço precisam ser lidos.
  if (os.tipoServico.exigeQR) {
    const pontos = await prisma.pontoQR.findMany({
      where: { enderecoId: os.enderecoId, ativo: true, deletedAt: null },
      select: { id: true, codigo: true },
    });
    const lidos = new Set(os.leituras.map((l) => l.pontoId));
    const faltando = pontos.filter((p) => !lidos.has(p.id));
    if (faltando.length) {
      faltas.push(
        `Escanear ${faltando.length} ponto(s) ainda não lido(s): ${faltando.map((p) => p.codigo).join(', ')}.`,
      );
    }
  }

  if (!os.assinaturaImagem) faltas.push('Coletar a assinatura do cliente.');

  return faltas;
}

export function exigirStatus(atual: string, permitidos: string[], acao: string) {
  if (!permitidos.includes(atual)) {
    throw ErroRegra(`Não é possível ${acao} uma OS com status ${atual.toLowerCase().replace('_', ' ')}.`);
  }
}
