-- Horarios em botoes de toque (D-284).
--
-- ADITIVA: uma coluna em `AiTenantConfig` e uma em `Message`, com default. Todo
-- negocio nasce desligado, e mensagem ja gravada fica sem botoes.
--
-- ROLLBACK: as colunas podem ser removidas; o binario anterior nao as le.
ALTER TABLE "AiTenantConfig" ADD COLUMN IF NOT EXISTS "timeButtons" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Message" ADD COLUMN IF NOT EXISTS "buttons" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
