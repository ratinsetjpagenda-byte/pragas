-- CreateEnum
CREATE TYPE "Papel" AS ENUM ('ADMIN', 'OPERADOR', 'RT', 'TECNICO');

-- CreateEnum
CREATE TYPE "TipoPessoa" AS ENUM ('PF', 'PJ');

-- CreateEnum
CREATE TYPE "TipoCentro" AS ENUM ('DEPOSITO', 'VEICULO');

-- CreateEnum
CREATE TYPE "TipoMovimento" AS ENUM ('ENTRADA', 'TRANSFERENCIA', 'CONSUMO', 'DESCARTE', 'AJUSTE');

-- CreateEnum
CREATE TYPE "TipoFaturamento" AS ENUM ('POR_CONTRATO', 'POR_SERVICO');

-- CreateEnum
CREATE TYPE "TipoAgenda" AS ENUM ('SERVICO', 'VISITA', 'ATIVIDADE_LIVRE', 'RESERVA');

-- CreateEnum
CREATE TYPE "StatusOS" AS ENUM ('AGENDADO', 'EM_ANDAMENTO', 'CONCLUIDO', 'NAO_EXECUTADO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "Execucao" AS ENUM ('PENDENTE', 'EXECUTADO', 'NAO_EXECUTADO');

-- CreateEnum
CREATE TYPE "Confirmacao" AS ENUM ('NAO_CONFIRMADO', 'CONFIRMADO_MANUAL', 'CONFIRMADO_EMAIL');

-- CreateEnum
CREATE TYPE "EstadoParcela" AS ENUM ('A_VENCER', 'PAGO', 'EM_ATRASO', 'CANCELADO', 'PREJUIZO', 'SEM_FATURAMENTO');

-- CreateTable
CREATE TABLE "tenants" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "cnpj" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuarios" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "senhaHash" TEXT NOT NULL,
    "papel" "Papel" NOT NULL,
    "cargo" TEXT,
    "cpf" TEXT,
    "telefone" TEXT,
    "registroCRQ" TEXT,
    "comissaoPct" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "admissao" TIMESTAMP(3),
    "ultimoLogin" TIMESTAMP(3),
    "falhasLogin" INTEGER NOT NULL DEFAULT 0,
    "bloqueadoAte" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessoes" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "revogadaEm" TIMESTAMP(3),
    "substituiId" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "usuarioId" TEXT,
    "acao" TEXT NOT NULL,
    "entidade" TEXT NOT NULL,
    "entidadeId" TEXT,
    "antes" JSONB,
    "depois" JSONB,
    "ip" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clientes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "tipo" "TipoPessoa" NOT NULL,
    "documento" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "razaoSocial" TEXT,
    "inscEstadual" TEXT,
    "isentoIE" BOOLEAN NOT NULL DEFAULT false,
    "comoEncontrou" TEXT,
    "prospecto" BOOLEAN NOT NULL DEFAULT false,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "observacoes" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "clientes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enderecos" (
    "id" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "logradouro" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "complemento" TEXT,
    "bairro" TEXT NOT NULL,
    "cidade" TEXT NOT NULL,
    "uf" VARCHAR(2) NOT NULL,
    "cep" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "rotaId" TEXT,
    "areaM2" INTEGER,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "principal" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "enderecos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "telefones" (
    "id" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "funcao" TEXT,

    CONSTRAINT "telefones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contatos" (
    "id" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "cargo" TEXT,
    "telefone" TEXT,
    "email" TEXT,
    "paraOS" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "contatos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rotas" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "bairros" TEXT,
    "ativa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "rotas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tipos_servico" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ramo" TEXT NOT NULL,
    "duracaoMin" INTEGER NOT NULL DEFAULT 60,
    "garantiaMes" INTEGER NOT NULL DEFAULT 6,
    "valorBase" INTEGER NOT NULL DEFAULT 0,
    "exigeQR" BOOLEAN NOT NULL DEFAULT false,
    "ativo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "tipos_servico_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pragas" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,

    CONSTRAINT "pragas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "produtos" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "principio_ativo" TEXT,
    "fabricante" TEXT,
    "grupoQuimico" TEXT,
    "registroMS" TEXT,
    "dosePadrao" TEXT,
    "diluentePadrao" TEXT,
    "unidade" TEXT NOT NULL DEFAULT 'L',
    "estoqueMinimo" INTEGER NOT NULL DEFAULT 0,
    "exigeQR" BOOLEAN NOT NULL DEFAULT false,
    "ativo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "produtos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lotes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "produtoId" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "codigoQR" TEXT,
    "fabricacao" TIMESTAMP(3),
    "validade" TIMESTAMP(3),
    "notaFiscal" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipamentos" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT,
    "patrimonio" TEXT,
    "ultimaManut" TIMESTAMP(3),
    "proximaManut" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'Em uso',

    CONSTRAINT "equipamentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "centros_estoque" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" "TipoCentro" NOT NULL,
    "responsavelId" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "centros_estoque_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "estoque_saldos" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "centroId" TEXT NOT NULL,
    "produtoId" TEXT NOT NULL,
    "loteId" TEXT,
    "quantidade" INTEGER NOT NULL DEFAULT 0,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "estoque_saldos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimentos_estoque" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "tipo" "TipoMovimento" NOT NULL,
    "produtoId" TEXT NOT NULL,
    "loteId" TEXT,
    "quantidade" INTEGER NOT NULL,
    "origemId" TEXT,
    "destinoId" TEXT,
    "documento" TEXT,
    "ordemId" TEXT,
    "usuarioId" TEXT,
    "observacao" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimentos_estoque_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pontos_qr" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "enderecoId" TEXT NOT NULL,
    "codigoQR" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "local" TEXT NOT NULL,
    "instaladoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "pontos_qr_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contratos" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "gestorId" TEXT,
    "dataVenda" TIMESTAMP(3) NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "fim" TIMESTAMP(3) NOT NULL,
    "renovacao" TEXT,
    "faturamento" "TipoFaturamento" NOT NULL,
    "valorMensal" INTEGER NOT NULL,
    "situacao" TEXT NOT NULL DEFAULT 'Ativo',
    "assinado" BOOLEAN NOT NULL DEFAULT false,
    "docPendente" BOOLEAN NOT NULL DEFAULT false,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "contratos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plano_acao_itens" (
    "id" TEXT NOT NULL,
    "contratoId" TEXT NOT NULL,
    "tipoServicoId" TEXT NOT NULL,
    "frequencia" TEXT NOT NULL,
    "diaDoMes" INTEGER NOT NULL DEFAULT 10,
    "enderecos" TEXT,
    "previstas" INTEGER NOT NULL DEFAULT 0,
    "executadas" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "plano_acao_itens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ordens_servico" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "tipoAgenda" "TipoAgenda" NOT NULL DEFAULT 'SERVICO',
    "clienteId" TEXT NOT NULL,
    "enderecoId" TEXT NOT NULL,
    "contratoId" TEXT,
    "tipoServicoId" TEXT NOT NULL,
    "rotaId" TEXT,
    "tecnicoId" TEXT NOT NULL,
    "responsavelTecnicoId" TEXT,
    "dataAgendada" TIMESTAMP(3) NOT NULL,
    "duracaoMin" INTEGER NOT NULL DEFAULT 60,
    "garantiaMeses" INTEGER NOT NULL DEFAULT 6,
    "status" "StatusOS" NOT NULL DEFAULT 'AGENDADO',
    "execucao" "Execucao" NOT NULL DEFAULT 'PENDENTE',
    "confirmacao" "Confirmacao" NOT NULL DEFAULT 'NAO_CONFIRMADO',
    "motivoNaoExecucao" TEXT,
    "checkinEm" TIMESTAMP(3),
    "checkinLat" DOUBLE PRECISION,
    "checkinLng" DOUBLE PRECISION,
    "checkoutEm" TIMESTAMP(3),
    "valor" INTEGER NOT NULL DEFAULT 0,
    "formaPagamento" TEXT NOT NULL DEFAULT 'PIX',
    "parcelasQtd" INTEGER NOT NULL DEFAULT 1,
    "observacoes" TEXT,
    "verificacoes" TEXT,
    "assinaturaNome" TEXT,
    "assinaturaEm" TIMESTAMP(3),
    "npsNota" INTEGER,
    "npsComentario" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "ordens_servico_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "os_pragas" (
    "ordemId" TEXT NOT NULL,
    "pragaId" TEXT NOT NULL,

    CONSTRAINT "os_pragas_pkey" PRIMARY KEY ("ordemId","pragaId")
);

-- CreateTable
CREATE TABLE "os_produtos" (
    "id" TEXT NOT NULL,
    "ordemId" TEXT NOT NULL,
    "produtoId" TEXT NOT NULL,
    "loteId" TEXT NOT NULL,
    "quantidade" INTEGER NOT NULL,
    "dose" TEXT,
    "diluente" TEXT,
    "equipamentoId" TEXT,
    "qrLidoEm" TIMESTAMP(3),
    "qrLat" DOUBLE PRECISION,
    "qrLng" DOUBLE PRECISION,
    "qrDistanciaM" INTEGER,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "os_produtos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "os_leituras" (
    "id" TEXT NOT NULL,
    "ordemId" TEXT NOT NULL,
    "pontoId" TEXT NOT NULL,
    "lidoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "distanciaM" INTEGER,
    "condicao" TEXT NOT NULL,
    "acao" TEXT NOT NULL,
    "observacao" TEXT,

    CONSTRAINT "os_leituras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "os_fotos" (
    "id" TEXT NOT NULL,
    "ordemId" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "legenda" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "os_fotos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parcelas" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "ordemId" TEXT,
    "contratoId" TEXT,
    "clienteId" TEXT NOT NULL,
    "numero" TEXT NOT NULL DEFAULT '1/1',
    "vencimento" TIMESTAMP(3) NOT NULL,
    "valor" INTEGER NOT NULL,
    "forma" TEXT NOT NULL DEFAULT 'PIX',
    "estado" "EstadoParcela" NOT NULL DEFAULT 'A_VENCER',
    "pagoEm" TIMESTAMP(3),
    "asaasId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parcelas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- CreateIndex
CREATE INDEX "usuarios_tenantId_papel_idx" ON "usuarios"("tenantId", "papel");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_tenantId_email_key" ON "usuarios"("tenantId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "sessoes_tokenHash_key" ON "sessoes"("tokenHash");

-- CreateIndex
CREATE INDEX "sessoes_usuarioId_idx" ON "sessoes"("usuarioId");

-- CreateIndex
CREATE INDEX "sessoes_expiraEm_idx" ON "sessoes"("expiraEm");

-- CreateIndex
CREATE INDEX "audit_logs_tenantId_entidade_entidadeId_idx" ON "audit_logs"("tenantId", "entidade", "entidadeId");

-- CreateIndex
CREATE INDEX "audit_logs_tenantId_criadoEm_idx" ON "audit_logs"("tenantId", "criadoEm");

-- CreateIndex
CREATE INDEX "clientes_tenantId_nome_idx" ON "clientes"("tenantId", "nome");

-- CreateIndex
CREATE UNIQUE INDEX "clientes_tenantId_documento_key" ON "clientes"("tenantId", "documento");

-- CreateIndex
CREATE INDEX "enderecos_clienteId_idx" ON "enderecos"("clienteId");

-- CreateIndex
CREATE INDEX "telefones_clienteId_idx" ON "telefones"("clienteId");

-- CreateIndex
CREATE INDEX "contatos_clienteId_idx" ON "contatos"("clienteId");

-- CreateIndex
CREATE UNIQUE INDEX "rotas_tenantId_nome_key" ON "rotas"("tenantId", "nome");

-- CreateIndex
CREATE UNIQUE INDEX "tipos_servico_tenantId_nome_key" ON "tipos_servico"("tenantId", "nome");

-- CreateIndex
CREATE UNIQUE INDEX "pragas_tenantId_nome_key" ON "pragas"("tenantId", "nome");

-- CreateIndex
CREATE UNIQUE INDEX "produtos_tenantId_nome_key" ON "produtos"("tenantId", "nome");

-- CreateIndex
CREATE INDEX "lotes_tenantId_validade_idx" ON "lotes"("tenantId", "validade");

-- CreateIndex
CREATE UNIQUE INDEX "lotes_tenantId_produtoId_codigo_key" ON "lotes"("tenantId", "produtoId", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "lotes_tenantId_codigoQR_key" ON "lotes"("tenantId", "codigoQR");

-- CreateIndex
CREATE UNIQUE INDEX "centros_estoque_responsavelId_key" ON "centros_estoque"("responsavelId");

-- CreateIndex
CREATE UNIQUE INDEX "centros_estoque_tenantId_nome_key" ON "centros_estoque"("tenantId", "nome");

-- CreateIndex
CREATE INDEX "estoque_saldos_tenantId_produtoId_idx" ON "estoque_saldos"("tenantId", "produtoId");

-- CreateIndex
CREATE UNIQUE INDEX "estoque_saldos_centroId_produtoId_loteId_key" ON "estoque_saldos"("centroId", "produtoId", "loteId");

-- CreateIndex
CREATE INDEX "movimentos_estoque_tenantId_criadoEm_idx" ON "movimentos_estoque"("tenantId", "criadoEm");

-- CreateIndex
CREATE INDEX "movimentos_estoque_tenantId_produtoId_loteId_idx" ON "movimentos_estoque"("tenantId", "produtoId", "loteId");

-- CreateIndex
CREATE INDEX "pontos_qr_enderecoId_ativo_idx" ON "pontos_qr"("enderecoId", "ativo");

-- CreateIndex
CREATE UNIQUE INDEX "pontos_qr_tenantId_codigoQR_key" ON "pontos_qr"("tenantId", "codigoQR");

-- CreateIndex
CREATE INDEX "contratos_tenantId_situacao_idx" ON "contratos"("tenantId", "situacao");

-- CreateIndex
CREATE UNIQUE INDEX "contratos_tenantId_numero_key" ON "contratos"("tenantId", "numero");

-- CreateIndex
CREATE INDEX "plano_acao_itens_contratoId_idx" ON "plano_acao_itens"("contratoId");

-- CreateIndex
CREATE INDEX "ordens_servico_tenantId_dataAgendada_idx" ON "ordens_servico"("tenantId", "dataAgendada");

-- CreateIndex
CREATE INDEX "ordens_servico_tenantId_tecnicoId_dataAgendada_idx" ON "ordens_servico"("tenantId", "tecnicoId", "dataAgendada");

-- CreateIndex
CREATE INDEX "ordens_servico_tenantId_clienteId_idx" ON "ordens_servico"("tenantId", "clienteId");

-- CreateIndex
CREATE INDEX "ordens_servico_tenantId_status_idx" ON "ordens_servico"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ordens_servico_tenantId_numero_key" ON "ordens_servico"("tenantId", "numero");

-- CreateIndex
CREATE INDEX "os_produtos_ordemId_idx" ON "os_produtos"("ordemId");

-- CreateIndex
CREATE INDEX "os_leituras_pontoId_idx" ON "os_leituras"("pontoId");

-- CreateIndex
CREATE UNIQUE INDEX "os_leituras_ordemId_pontoId_key" ON "os_leituras"("ordemId", "pontoId");

-- CreateIndex
CREATE INDEX "os_fotos_ordemId_idx" ON "os_fotos"("ordemId");

-- CreateIndex
CREATE INDEX "parcelas_tenantId_estado_idx" ON "parcelas"("tenantId", "estado");

-- CreateIndex
CREATE INDEX "parcelas_tenantId_vencimento_idx" ON "parcelas"("tenantId", "vencimento");

-- CreateIndex
CREATE INDEX "parcelas_asaasId_idx" ON "parcelas"("asaasId");

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessoes" ADD CONSTRAINT "sessoes_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enderecos" ADD CONSTRAINT "enderecos_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enderecos" ADD CONSTRAINT "enderecos_rotaId_fkey" FOREIGN KEY ("rotaId") REFERENCES "rotas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "telefones" ADD CONSTRAINT "telefones_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contatos" ADD CONSTRAINT "contatos_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rotas" ADD CONSTRAINT "rotas_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tipos_servico" ADD CONSTRAINT "tipos_servico_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pragas" ADD CONSTRAINT "pragas_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "produtos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipamentos" ADD CONSTRAINT "equipamentos_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "centros_estoque" ADD CONSTRAINT "centros_estoque_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "centros_estoque" ADD CONSTRAINT "centros_estoque_responsavelId_fkey" FOREIGN KEY ("responsavelId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estoque_saldos" ADD CONSTRAINT "estoque_saldos_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estoque_saldos" ADD CONSTRAINT "estoque_saldos_centroId_fkey" FOREIGN KEY ("centroId") REFERENCES "centros_estoque"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estoque_saldos" ADD CONSTRAINT "estoque_saldos_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "produtos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "estoque_saldos" ADD CONSTRAINT "estoque_saldos_loteId_fkey" FOREIGN KEY ("loteId") REFERENCES "lotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_loteId_fkey" FOREIGN KEY ("loteId") REFERENCES "lotes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_origemId_fkey" FOREIGN KEY ("origemId") REFERENCES "centros_estoque"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_destinoId_fkey" FOREIGN KEY ("destinoId") REFERENCES "centros_estoque"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_ordemId_fkey" FOREIGN KEY ("ordemId") REFERENCES "ordens_servico"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentos_estoque" ADD CONSTRAINT "movimentos_estoque_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pontos_qr" ADD CONSTRAINT "pontos_qr_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pontos_qr" ADD CONSTRAINT "pontos_qr_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pontos_qr" ADD CONSTRAINT "pontos_qr_enderecoId_fkey" FOREIGN KEY ("enderecoId") REFERENCES "enderecos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_gestorId_fkey" FOREIGN KEY ("gestorId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plano_acao_itens" ADD CONSTRAINT "plano_acao_itens_contratoId_fkey" FOREIGN KEY ("contratoId") REFERENCES "contratos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plano_acao_itens" ADD CONSTRAINT "plano_acao_itens_tipoServicoId_fkey" FOREIGN KEY ("tipoServicoId") REFERENCES "tipos_servico"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_enderecoId_fkey" FOREIGN KEY ("enderecoId") REFERENCES "enderecos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_contratoId_fkey" FOREIGN KEY ("contratoId") REFERENCES "contratos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_tipoServicoId_fkey" FOREIGN KEY ("tipoServicoId") REFERENCES "tipos_servico"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_rotaId_fkey" FOREIGN KEY ("rotaId") REFERENCES "rotas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_tecnicoId_fkey" FOREIGN KEY ("tecnicoId") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_responsavelTecnicoId_fkey" FOREIGN KEY ("responsavelTecnicoId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "os_pragas" ADD CONSTRAINT "os_pragas_ordemId_fkey" FOREIGN KEY ("ordemId") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "os_pragas" ADD CONSTRAINT "os_pragas_pragaId_fkey" FOREIGN KEY ("pragaId") REFERENCES "pragas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "os_produtos" ADD CONSTRAINT "os_produtos_ordemId_fkey" FOREIGN KEY ("ordemId") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "os_produtos" ADD CONSTRAINT "os_produtos_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "produtos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "os_produtos" ADD CONSTRAINT "os_produtos_loteId_fkey" FOREIGN KEY ("loteId") REFERENCES "lotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "os_produtos" ADD CONSTRAINT "os_produtos_equipamentoId_fkey" FOREIGN KEY ("equipamentoId") REFERENCES "equipamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "os_leituras" ADD CONSTRAINT "os_leituras_ordemId_fkey" FOREIGN KEY ("ordemId") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "os_leituras" ADD CONSTRAINT "os_leituras_pontoId_fkey" FOREIGN KEY ("pontoId") REFERENCES "pontos_qr"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "os_fotos" ADD CONSTRAINT "os_fotos_ordemId_fkey" FOREIGN KEY ("ordemId") REFERENCES "ordens_servico"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcelas" ADD CONSTRAINT "parcelas_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcelas" ADD CONSTRAINT "parcelas_ordemId_fkey" FOREIGN KEY ("ordemId") REFERENCES "ordens_servico"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcelas" ADD CONSTRAINT "parcelas_contratoId_fkey" FOREIGN KEY ("contratoId") REFERENCES "contratos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcelas" ADD CONSTRAINT "parcelas_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
