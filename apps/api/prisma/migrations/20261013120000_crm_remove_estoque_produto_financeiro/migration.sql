-- DropForeignKey
ALTER TABLE "centros_estoque" DROP CONSTRAINT "centros_estoque_responsavelId_fkey";

-- DropForeignKey
ALTER TABLE "centros_estoque" DROP CONSTRAINT "centros_estoque_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "equipamentos" DROP CONSTRAINT "equipamentos_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "estoque_saldos" DROP CONSTRAINT "estoque_saldos_centroId_fkey";

-- DropForeignKey
ALTER TABLE "estoque_saldos" DROP CONSTRAINT "estoque_saldos_loteId_fkey";

-- DropForeignKey
ALTER TABLE "estoque_saldos" DROP CONSTRAINT "estoque_saldos_produtoId_fkey";

-- DropForeignKey
ALTER TABLE "estoque_saldos" DROP CONSTRAINT "estoque_saldos_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "eventos_webhook" DROP CONSTRAINT "eventos_webhook_parcelaId_fkey";

-- DropForeignKey
ALTER TABLE "eventos_webhook" DROP CONSTRAINT "eventos_webhook_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "lotes" DROP CONSTRAINT "lotes_produtoId_fkey";

-- DropForeignKey
ALTER TABLE "lotes" DROP CONSTRAINT "lotes_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "movimentos_estoque" DROP CONSTRAINT "movimentos_estoque_destinoId_fkey";

-- DropForeignKey
ALTER TABLE "movimentos_estoque" DROP CONSTRAINT "movimentos_estoque_loteId_fkey";

-- DropForeignKey
ALTER TABLE "movimentos_estoque" DROP CONSTRAINT "movimentos_estoque_ordemId_fkey";

-- DropForeignKey
ALTER TABLE "movimentos_estoque" DROP CONSTRAINT "movimentos_estoque_origemId_fkey";

-- DropForeignKey
ALTER TABLE "movimentos_estoque" DROP CONSTRAINT "movimentos_estoque_produtoId_fkey";

-- DropForeignKey
ALTER TABLE "movimentos_estoque" DROP CONSTRAINT "movimentos_estoque_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "movimentos_estoque" DROP CONSTRAINT "movimentos_estoque_usuarioId_fkey";

-- DropForeignKey
ALTER TABLE "os_produtos" DROP CONSTRAINT "os_produtos_equipamentoId_fkey";

-- DropForeignKey
ALTER TABLE "os_produtos" DROP CONSTRAINT "os_produtos_loteId_fkey";

-- DropForeignKey
ALTER TABLE "os_produtos" DROP CONSTRAINT "os_produtos_ordemId_fkey";

-- DropForeignKey
ALTER TABLE "os_produtos" DROP CONSTRAINT "os_produtos_produtoId_fkey";

-- DropForeignKey
ALTER TABLE "parcelas" DROP CONSTRAINT "parcelas_clienteId_fkey";

-- DropForeignKey
ALTER TABLE "parcelas" DROP CONSTRAINT "parcelas_contratoId_fkey";

-- DropForeignKey
ALTER TABLE "parcelas" DROP CONSTRAINT "parcelas_ordemId_fkey";

-- DropForeignKey
ALTER TABLE "parcelas" DROP CONSTRAINT "parcelas_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "produtos" DROP CONSTRAINT "produtos_tenantId_fkey";

-- AlterTable
ALTER TABLE "contratos" DROP COLUMN "faturamento",
DROP COLUMN "valorMensal";

-- AlterTable
ALTER TABLE "ordens_servico" DROP COLUMN "formaPagamento",
DROP COLUMN "parcelasQtd",
DROP COLUMN "valor";

-- AlterTable
ALTER TABLE "plano_acao_itens" DROP COLUMN "valor";

-- DropTable
DROP TABLE "centros_estoque";

-- DropTable
DROP TABLE "equipamentos";

-- DropTable
DROP TABLE "estoque_saldos";

-- DropTable
DROP TABLE "eventos_webhook";

-- DropTable
DROP TABLE "lotes";

-- DropTable
DROP TABLE "movimentos_estoque";

-- DropTable
DROP TABLE "os_produtos";

-- DropTable
DROP TABLE "parcelas";

-- DropTable
DROP TABLE "produtos";

-- DropEnum
DROP TYPE "EstadoParcela";

-- DropEnum
DROP TYPE "TipoCentro";

-- DropEnum
DROP TYPE "TipoFaturamento";

-- DropEnum
DROP TYPE "TipoMovimento";

