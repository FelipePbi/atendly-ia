-- Copia da liberacao da Fidelidade, que e do BFF (D-248). So existe linha para
-- quem ja teve a liberacao mudada; desligada, a cliente nao ve nem ouve do
-- cartao, e os dados ficam.
CREATE TABLE "LoyaltyAccess" (
    "tenantId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoyaltyAccess_pkey" PRIMARY KEY ("tenantId")
);

-- Isolamento entre negocios (D-246).
ALTER TABLE "LoyaltyAccess" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LoyaltyAccess" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "LoyaltyAccess"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
