-- Acessos a area da cliente (D-260): quando abriu, ate onde rolou e o que
-- tocou. Sem IP, aparelho ou localizacao.
CREATE TABLE "CustomerAreaVisit" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "parts" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "actions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "CustomerAreaVisit_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CustomerAreaVisit_parts_check"
      CHECK ("parts" <@ ARRAY['CARD', 'UPCOMING', 'REFERRAL', 'HISTORY', 'END']),
    CONSTRAINT "CustomerAreaVisit_actions_check"
      CHECK ("actions" <@ ARRAY['BOOK', 'CHANGE', 'CANCEL', 'COPY_CODE', 'INVITE', 'LEAVE'])
);

CREATE INDEX "CustomerAreaVisit_tenantId_customerId_openedAt_idx" ON "CustomerAreaVisit"("tenantId", "customerId", "openedAt");
CREATE INDEX "CustomerAreaVisit_tenantId_openedAt_idx" ON "CustomerAreaVisit"("tenantId", "openedAt");
CREATE INDEX "CustomerAreaVisit_lastSeenAt_idx" ON "CustomerAreaVisit"("lastSeenAt");

ALTER TABLE "CustomerAreaVisit" ADD CONSTRAINT "CustomerAreaVisit_customer_fkey"
  FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Isolamento entre negocios (D-246).
ALTER TABLE "CustomerAreaVisit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CustomerAreaVisit" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "CustomerAreaVisit"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
