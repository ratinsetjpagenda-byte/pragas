import type { PrismaClient } from '@prisma/client';

/**
 * Remove uma empresa inteira e todos os dados dela.
 *
 * Por que não um simples `tenant.delete()` com cascata:
 * várias tabelas apontam para o mesmo registro por caminhos diferentes
 * (a OS aponta para cliente, endereço, tipo de serviço e técnico — e todos
 * eles também pertencem ao tenant). Numa cascata única, o Postgres pode
 * checar uma chave estrangeira antes de a outra cascata ter removido quem
 * depende dela, e a operação falha. Apagando das folhas para a raiz,
 * a ordem é garantida.
 *
 * Usada pelo seed e pela saída de um cliente do PaaS. Não importa env nem
 * logger de propósito: roda em script isolado.
 */
export async function apagarTenant(prisma: PrismaClient, tenantId: string) {
  const daOS = { ordem: { tenantId } };

  await prisma.$transaction(
    [
      // Filhos da OS
      prisma.oSLeitura.deleteMany({ where: daOS }),
      prisma.oSProduto.deleteMany({ where: daOS }),
      prisma.oSFoto.deleteMany({ where: daOS }),
      prisma.oSPraga.deleteMany({ where: daOS }),
      // O que referencia a OS
      // Antes das parcelas: o histórico aponta para elas.
      prisma.eventoWebhook.deleteMany({ where: { tenantId } }),
      prisma.parcela.deleteMany({ where: { tenantId } }),
      prisma.movimentoEstoque.deleteMany({ where: { tenantId } }),
      prisma.ordemServico.deleteMany({ where: { tenantId } }),
      // Contratos
      prisma.planoAcaoItem.deleteMany({ where: { contrato: { tenantId } } }),
      prisma.contrato.deleteMany({ where: { tenantId } }),
      // Estoque e campo
      prisma.estoqueSaldo.deleteMany({ where: { tenantId } }),
      prisma.pontoQR.deleteMany({ where: { tenantId } }),
      prisma.lote.deleteMany({ where: { tenantId } }),
      prisma.produto.deleteMany({ where: { tenantId } }),
      // O resto (clientes, usuários, catálogos, auditoria) sai pela cascata do tenant
      prisma.tenant.delete({ where: { id: tenantId } }),
    ],
  );
}
