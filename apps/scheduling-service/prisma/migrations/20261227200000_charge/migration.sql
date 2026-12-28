-- Cobrancas: o que a cliente ficou devendo (2026-12-27, D-244). ADITIVA.
CREATE TABLE "Charge" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "dueDate" TEXT,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "settledAt" TIMESTAMP(3),
    "lastRemindedAt" TIMESTAMP(3),
    "remindCount" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Charge_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Charge_status_check" CHECK ("status" IN ('OPEN', 'PAID', 'CANCELLED')),
    CONSTRAINT "Charge_amount_check" CHECK ("amount" > 0 AND "paidAmount" >= 0 AND "paidAmount" <= "amount"),
    CONSTRAINT "Charge_dueDate_check" CHECK ("dueDate" IS NULL OR "dueDate" ~ '^\d{4}-\d{2}-\d{2}$')
);

-- Um atendimento tem no maximo uma cobranca.
CREATE UNIQUE INDEX "Charge_tenantId_appointmentId_key" ON "Charge"("tenantId", "appointmentId");
CREATE INDEX "Charge_tenantId_status_dueDate_idx" ON "Charge"("tenantId", "status", "dueDate");
CREATE INDEX "Charge_tenantId_customerId_idx" ON "Charge"("tenantId", "customerId");

ALTER TABLE "Charge" ADD CONSTRAINT "Charge_customer_fkey" FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Charge" ADD CONSTRAINT "Charge_appointment_fkey" FOREIGN KEY ("tenantId", "appointmentId") REFERENCES "Appointment"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
