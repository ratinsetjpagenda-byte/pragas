-- CreateEnum
CREATE TYPE "OrigemOS" AS ENUM ('RATINSET', 'BENU');

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "benuResultado" JSONB,
ADD COLUMN     "benuSincronizadoEm" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "usuarios" ADD COLUMN     "benuId" INTEGER;

-- AlterTable
ALTER TABLE "clientes" ADD COLUMN     "benuId" INTEGER;

-- AlterTable
ALTER TABLE "enderecos" ADD COLUMN     "benuChave" TEXT;

-- AlterTable
ALTER TABLE "tipos_servico" ADD COLUMN     "benuId" INTEGER;

-- AlterTable
ALTER TABLE "ordens_servico" ADD COLUMN     "benuAtualizadoEm" TIMESTAMP(3),
ADD COLUMN     "benuDados" JSONB,
ADD COLUMN     "benuId" INTEGER,
ADD COLUMN     "origem" "OrigemOS" NOT NULL DEFAULT 'RATINSET';

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_tenantId_benuId_key" ON "usuarios"("tenantId", "benuId");

-- CreateIndex
CREATE UNIQUE INDEX "clientes_tenantId_benuId_key" ON "clientes"("tenantId", "benuId");

-- CreateIndex
CREATE INDEX "enderecos_clienteId_benuChave_idx" ON "enderecos"("clienteId", "benuChave");

-- CreateIndex
CREATE UNIQUE INDEX "tipos_servico_tenantId_benuId_key" ON "tipos_servico"("tenantId", "benuId");

-- CreateIndex
CREATE UNIQUE INDEX "ordens_servico_tenantId_benuId_key" ON "ordens_servico"("tenantId", "benuId");

