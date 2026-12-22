-- DropForeignKey
ALTER TABLE "contratos" DROP CONSTRAINT "contratos_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "contratos" DROP CONSTRAINT "contratos_clienteId_fkey";

-- DropForeignKey
ALTER TABLE "contratos" DROP CONSTRAINT "contratos_gestorId_fkey";

-- DropForeignKey
ALTER TABLE "plano_acao_itens" DROP CONSTRAINT "plano_acao_itens_contratoId_fkey";

-- DropForeignKey
ALTER TABLE "plano_acao_itens" DROP CONSTRAINT "plano_acao_itens_tipoServicoId_fkey";

-- DropForeignKey
ALTER TABLE "ordens_servico" DROP CONSTRAINT "ordens_servico_contratoId_fkey";

-- AlterTable
ALTER TABLE "ordens_servico" DROP COLUMN "contratoId";

-- DropTable
DROP TABLE "contratos";

-- DropTable
DROP TABLE "plano_acao_itens";

