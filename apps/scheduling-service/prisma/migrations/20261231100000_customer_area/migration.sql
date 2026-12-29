-- Area da cliente (D-247): link pessoal e servico que aparece sem o nome.

ALTER TABLE "Service" ADD COLUMN "discreet" BOOLEAN NOT NULL DEFAULT false;

-- Guarda so o hash do codigo: um vazamento do banco nao abre pagina nenhuma.
CREATE TABLE "CustomerAreaLink" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rotatedAt" TIMESTAMP(3),

    CONSTRAINT "CustomerAreaLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerAreaLink_tokenHash_key" ON "CustomerAreaLink"("tokenHash");
CREATE UNIQUE INDEX "CustomerAreaLink_tenantId_customerId_key" ON "CustomerAreaLink"("tenantId", "customerId");
ALTER TABLE "CustomerAreaLink" ADD CONSTRAINT "CustomerAreaLink_customer_fkey"
  FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Isolamento entre negocios (D-246).
ALTER TABLE "CustomerAreaLink" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CustomerAreaLink" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "CustomerAreaLink"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
