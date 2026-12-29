-- Funcoes liberadas por conta, pela area administrativa (D-248).
ALTER TYPE "NotificationKind" ADD VALUE 'FEATURE_ENABLED';
ALTER TYPE "NotificationKind" ADD VALUE 'FEATURE_DISABLED';

CREATE TABLE "TenantFeature" (
    "tenantId" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL,
    "changedBy" TEXT NOT NULL,

    CONSTRAINT "TenantFeature_pkey" PRIMARY KEY ("tenantId", "feature")
);

ALTER TABLE "TenantFeature" ADD CONSTRAINT "TenantFeature_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Isolamento entre negocios (D-246).
ALTER TABLE "TenantFeature" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantFeature" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "TenantFeature"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
