-- AlterTable
ALTER TABLE "enderecos" ADD COLUMN     "coordenadasEm" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "os_leituras" ADD COLUMN     "manual" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "os_produtos" ADD COLUMN     "qrManual" BOOLEAN NOT NULL DEFAULT false;
