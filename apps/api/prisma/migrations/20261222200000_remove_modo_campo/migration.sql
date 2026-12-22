-- DropForeignKey
ALTER TABLE "pontos_qr" DROP CONSTRAINT "pontos_qr_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "pontos_qr" DROP CONSTRAINT "pontos_qr_clienteId_fkey";

-- DropForeignKey
ALTER TABLE "pontos_qr" DROP CONSTRAINT "pontos_qr_enderecoId_fkey";

-- DropForeignKey
ALTER TABLE "os_leituras" DROP CONSTRAINT "os_leituras_ordemId_fkey";

-- DropForeignKey
ALTER TABLE "os_leituras" DROP CONSTRAINT "os_leituras_pontoId_fkey";

-- DropForeignKey
ALTER TABLE "os_fotos" DROP CONSTRAINT "os_fotos_ordemId_fkey";

-- AlterTable
ALTER TABLE "tipos_servico" DROP COLUMN "exigeQR";

-- AlterTable
ALTER TABLE "ordens_servico" DROP COLUMN "assinaturaEm",
DROP COLUMN "assinaturaImagem",
DROP COLUMN "assinaturaNome",
DROP COLUMN "npsComentario",
DROP COLUMN "npsNota",
DROP COLUMN "verificacoes";

-- DropTable
DROP TABLE "pontos_qr";

-- DropTable
DROP TABLE "os_leituras";

-- DropTable
DROP TABLE "os_fotos";

