-- Logo do negocio (D-252).
CREATE TABLE "BusinessLogo" (
    "tenantId" TEXT NOT NULL,
    "image" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessLogo_pkey" PRIMARY KEY ("tenantId")
);

ALTER TABLE "BusinessLogo" ADD CONSTRAINT "BusinessLogo_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Isolamento entre negocios (D-246).
ALTER TABLE "BusinessLogo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BusinessLogo" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "BusinessLogo"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
