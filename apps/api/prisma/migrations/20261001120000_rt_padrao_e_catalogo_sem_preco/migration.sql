-- Decisões da reunião de 01/10/2026.

-- 1. O Responsável Técnico é um só na empresa: deixa de ser escolhido por OS.
ALTER TABLE "tenants" ADD COLUMN "responsavelTecnicoId" TEXT;
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_responsavelTecnicoId_fkey"
  FOREIGN KEY ("responsavelTecnicoId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Começa apontando para o RT que já existe, quando houver só um.
UPDATE "tenants" t SET "responsavelTecnicoId" = (
  SELECT u.id FROM "usuarios" u
  WHERE u."tenantId" = t.id AND u.papel = 'RT' AND u.ativo = true AND u."deletedAt" IS NULL
  LIMIT 1
);

-- 2. O valor por visita passa a ser do contrato, não da tabela de preços.
ALTER TABLE "plano_acao_itens" ADD COLUMN "valor" INTEGER NOT NULL DEFAULT 0;
UPDATE "plano_acao_itens" i SET "valor" = t."valorBase"
  FROM "tipos_servico" t WHERE t.id = i."tipoServicoId";

-- 3. Catálogo sem preço: o valor é informado na ordem de serviço.
ALTER TABLE "tipos_servico" DROP COLUMN "valorBase";

-- 4. Telefone ganha uma cópia só com dígitos, para a busca por telefone achar
--    o número mesmo quando quem digita não usa a mesma máscara.
ALTER TABLE "telefones" ADD COLUMN "digitos" TEXT NOT NULL DEFAULT '';
UPDATE "telefones" SET "digitos" = regexp_replace("numero", '\D', '', 'g');
CREATE INDEX "telefones_digitos_idx" ON "telefones"("digitos");
