import type { Prisma, TipoMovimento } from '@prisma/client';
import { ErroRegra } from '../../lib/erros.js';
import { formatarQtd } from '../../lib/numeros.js';

type Tx = Prisma.TransactionClient;

/**
 * Debita saldo de forma atômica.
 *
 * O `updateMany` com `quantidade >= qtd` no WHERE faz a checagem e o débito
 * numa única instrução SQL. Se dois técnicos lançarem o mesmo lote ao mesmo
 * tempo, só um passa — o outro recebe "saldo insuficiente". Ler o saldo,
 * comparar no código e depois gravar deixaria o estoque ficar negativo.
 */
async function debitar(tx: Tx, centroId: string, produtoId: string, loteId: string, qtd: number) {
  const r = await tx.estoqueSaldo.updateMany({
    where: { centroId, produtoId, loteId, quantidade: { gte: qtd } },
    data: { quantidade: { decrement: qtd } },
  });
  if (r.count === 0) {
    const atual = await tx.estoqueSaldo.findFirst({ where: { centroId, produtoId, loteId } });
    throw ErroRegra(
      `Saldo insuficiente neste centro: há ${formatarQtd(atual?.quantidade ?? 0)} e você tentou usar ${formatarQtd(qtd)}.`,
      { disponivel: atual?.quantidade ?? 0, solicitado: qtd },
    );
  }
}

async function creditar(
  tx: Tx,
  tenantId: string,
  centroId: string,
  produtoId: string,
  loteId: string,
  qtd: number,
) {
  await tx.estoqueSaldo.upsert({
    where: { centroId_produtoId_loteId: { centroId, produtoId, loteId } },
    create: { tenantId, centroId, produtoId, loteId, quantidade: qtd },
    update: { quantidade: { increment: qtd } },
  });
}

export interface Movimentar {
  tenantId: string;
  tipo: TipoMovimento;
  produtoId: string;
  loteId: string;
  quantidade: number; // centésimos, sempre positivo
  origemId?: string | null;
  destinoId?: string | null;
  documento?: string | null;
  ordemId?: string | null;
  usuarioId?: string | null;
  observacao?: string | null;
}

/** Único ponto de entrada para mexer em estoque. Deve rodar dentro de transação. */
export async function movimentar(tx: Tx, m: Movimentar) {
  if (!Number.isInteger(m.quantidade) || m.quantidade <= 0) {
    throw ErroRegra('A quantidade precisa ser maior que zero.');
  }

  switch (m.tipo) {
    case 'ENTRADA':
      if (!m.destinoId) throw ErroRegra('Entrada precisa de centro de destino.');
      await creditar(tx, m.tenantId, m.destinoId, m.produtoId, m.loteId, m.quantidade);
      break;
    case 'TRANSFERENCIA':
      if (!m.origemId || !m.destinoId) throw ErroRegra('Transferência precisa de origem e destino.');
      if (m.origemId === m.destinoId) throw ErroRegra('Origem e destino são o mesmo centro.');
      await debitar(tx, m.origemId, m.produtoId, m.loteId, m.quantidade);
      await creditar(tx, m.tenantId, m.destinoId, m.produtoId, m.loteId, m.quantidade);
      break;
    case 'CONSUMO':
    case 'DESCARTE':
      if (!m.origemId) throw ErroRegra('Saída precisa de centro de origem.');
      await debitar(tx, m.origemId, m.produtoId, m.loteId, m.quantidade);
      break;
    case 'AJUSTE':
      // Ajuste positivo entra no destino; negativo sai da origem.
      if (m.destinoId) await creditar(tx, m.tenantId, m.destinoId, m.produtoId, m.loteId, m.quantidade);
      else if (m.origemId) await debitar(tx, m.origemId, m.produtoId, m.loteId, m.quantidade);
      else throw ErroRegra('Ajuste precisa de origem ou destino.');
      if (!m.observacao) throw ErroRegra('Informe o motivo do ajuste de estoque.');
      break;
  }

  return tx.movimentoEstoque.create({
    data: {
      tenantId: m.tenantId,
      tipo: m.tipo,
      produtoId: m.produtoId,
      loteId: m.loteId,
      quantidade: m.quantidade,
      origemId: m.origemId ?? null,
      destinoId: m.destinoId ?? null,
      documento: m.documento ?? null,
      ordemId: m.ordemId ?? null,
      usuarioId: m.usuarioId ?? null,
      observacao: m.observacao ?? null,
    },
  });
}
