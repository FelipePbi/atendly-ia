-- Visual do cartao e da pagina da cliente (D-254).
CREATE TABLE "LoyaltyAppearance" (
    "tenantId" TEXT NOT NULL,
    "design" JSONB,
    "cover" BYTEA,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoyaltyAppearance_pkey" PRIMARY KEY ("tenantId")
);

ALTER TABLE "LoyaltyAppearance" ADD CONSTRAINT "LoyaltyAppearance_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Isolamento entre negocios (D-246).
ALTER TABLE "LoyaltyAppearance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LoyaltyAppearance" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "LoyaltyAppearance"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
