-- Foto que a cliente poe na propria pagina (D-263). A do WhatsApp nao entra
-- aqui: e buscada na hora. `hidden` e quem preferiu nao mostrar nenhuma.
CREATE TABLE "CustomerAreaPhoto" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "image" BYTEA,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerAreaPhoto_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CustomerAreaPhoto_choice_check" CHECK (("image" IS NOT NULL) <> "hidden"),
    CONSTRAINT "CustomerAreaPhoto_size_check" CHECK (octet_length("image") <= 262144)
);

CREATE UNIQUE INDEX "CustomerAreaPhoto_tenantId_customerId_key" ON "CustomerAreaPhoto"("tenantId", "customerId");
ALTER TABLE "CustomerAreaPhoto" ADD CONSTRAINT "CustomerAreaPhoto_customer_fkey"
  FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Isolamento entre negocios (D-246).
ALTER TABLE "CustomerAreaPhoto" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CustomerAreaPhoto" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "CustomerAreaPhoto"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
