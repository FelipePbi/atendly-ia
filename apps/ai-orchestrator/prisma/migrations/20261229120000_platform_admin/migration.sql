-- Area administrativa (D-245). ADITIVA: nenhuma linha existente muda.

-- Conta suspensa pelo administrador: a IA para e nada sai para clientes.
ALTER TABLE "AiTenantConfig" ADD COLUMN "suspendedAt" TIMESTAMP(3);

-- Cada chamada paga ao provedor de IA. Sem conteudo: so contagem e custo. Fica
-- fora da retencao de conversa, que apaga "AiRun" e levaria o historico junto.
CREATE TABLE "AiUsageEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "conversationId" TEXT,
    "kind" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OK',
    "errorCode" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "cachedInputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "audioSeconds" INTEGER NOT NULL DEFAULT 0,
    "costUsd" DECIMAL(14,8),
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiUsageEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AiUsageEvent_status_check" CHECK ("status" IN ('OK', 'ERROR')),
    CONSTRAINT "AiUsageEvent_kind_check" CHECK ("kind" IN ('REPLY', 'SUGGESTION', 'SUMMARY', 'AUDIO', 'KNOWLEDGE', 'CHECK'))
);
CREATE INDEX "AiUsageEvent_createdAt_idx" ON "AiUsageEvent"("createdAt");
CREATE INDEX "AiUsageEvent_tenantId_createdAt_idx" ON "AiUsageEvent"("tenantId", "createdAt");

-- Mensagens por conversa e por hora, so contagem: sobrevive a retencao, que
-- apaga "Message" depois de 30 a 365 dias.
CREATE TABLE "ConversationUsageHour" (
    "tenantId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "hour" TIMESTAMP(3) NOT NULL,
    "inbound" INTEGER NOT NULL DEFAULT 0,
    "aiReplies" INTEGER NOT NULL DEFAULT 0,
    "automated" INTEGER NOT NULL DEFAULT 0,
    "owner" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "held" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ConversationUsageHour_pkey" PRIMARY KEY ("tenantId", "conversationId", "hour")
);
CREATE INDEX "ConversationUsageHour_hour_idx" ON "ConversationUsageHour"("hour");

-- A contagem por hora le as mensagens recentes de todos os negocios.
CREATE INDEX "Message_createdAt_idx" ON "Message"("createdAt");
