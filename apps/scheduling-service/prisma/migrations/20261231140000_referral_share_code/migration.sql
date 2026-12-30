-- Codigo pessoal de indicacao, para dizer em voz alta: MARIA4821 (D-249).
-- Unico no negocio, e nao no produto todo: ele nunca abre pagina nenhuma.
-- ADITIVA: convite que ja existe ganha o codigo na proxima leitura.
ALTER TABLE "ReferralInvite" ADD COLUMN "shareCode" TEXT;
CREATE UNIQUE INDEX "ReferralInvite_tenantId_shareCode_key" ON "ReferralInvite"("tenantId", "shareCode");
