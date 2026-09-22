-- Histórico do que o Asaas avisou, guardado como chegou.
CREATE TABLE "eventos_webhook" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "origem" TEXT NOT NULL DEFAULT 'ASAAS',
    "evento" TEXT NOT NULL,
    "asaasId" TEXT,
    "parcelaId" TEXT,
    "resultado" TEXT NOT NULL,
    "detalhe" TEXT,
    "payload" JSONB NOT NULL,
    "recebidoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "eventos_webhook_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "eventos_webhook_tenantId_recebidoEm_idx" ON "eventos_webhook"("tenantId", "recebidoEm");
CREATE INDEX "eventos_webhook_asaasId_idx" ON "eventos_webhook"("asaasId");

ALTER TABLE "eventos_webhook" ADD CONSTRAINT "eventos_webhook_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "eventos_webhook" ADD CONSTRAINT "eventos_webhook_parcelaId_fkey"
  FOREIGN KEY ("parcelaId") REFERENCES "parcelas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
