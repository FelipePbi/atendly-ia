-- Fidelidade, etapa 1: regra do cartao, cartoes, extrato de selos e premios
-- (2026-12-30, D-247). ADITIVA: sem programa ligado, nada muda para ninguem.

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "loyaltyCheckedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "loyaltyOptOutAt" TIMESTAMP(3),
ADD COLUMN     "loyaltyOptOutBy" TEXT,
ADD COLUMN     "loyaltyReturnedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "LoyaltyProgram" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "stampsRequired" INTEGER NOT NULL,
    "rewardKind" TEXT NOT NULL,
    "rewardServiceId" TEXT,
    "rewardName" TEXT NOT NULL,
    "rewardAmount" DECIMAL(12,2),
    "eligibleServiceIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "onTimeBonus" INTEGER NOT NULL DEFAULT 1,
    "expiryNoticeDays" INTEGER NOT NULL DEFAULT 30,
    "rewardValidDays" INTEGER NOT NULL DEFAULT 90,
    "reminderLine" BOOLEAN NOT NULL DEFAULT true,
    "cardColor" TEXT NOT NULL,
    "activatedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoyaltyProgram_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoyaltyCard" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "LoyaltyCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoyaltyEntry" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "appointmentId" TEXT,
    "attendedCustomerId" TEXT,
    "visitDate" TEXT,
    "reason" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,

    CONSTRAINT "LoyaltyEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoyaltyReward" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "serviceId" TEXT,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(12,2),
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresOn" TEXT NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "appointmentId" TEXT,
    "attachedAt" TIMESTAMP(3),
    "attachedBy" TEXT,
    "itemId" TEXT,
    "previousPriceType" "PriceType",
    "previousPrice" DECIMAL(12,2),
    "appliedFinalValue" DECIMAL(12,2),
    "previousFinalValue" DECIMAL(12,2),

    CONSTRAINT "LoyaltyReward_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LoyaltyProgram_tenantId_createdAt_idx" ON "LoyaltyProgram"("tenantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyProgram_tenantId_id_key" ON "LoyaltyProgram"("tenantId", "id");

-- CreateIndex
CREATE INDEX "LoyaltyCard_tenantId_status_idx" ON "LoyaltyCard"("tenantId", "status");

-- CreateIndex
CREATE INDEX "LoyaltyCard_tenantId_customerId_idx" ON "LoyaltyCard"("tenantId", "customerId");

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyCard_tenantId_id_key" ON "LoyaltyCard"("tenantId", "id");

-- CreateIndex
CREATE INDEX "LoyaltyEntry_tenantId_cardId_createdAt_idx" ON "LoyaltyEntry"("tenantId", "cardId", "createdAt");

-- CreateIndex
CREATE INDEX "LoyaltyEntry_tenantId_appointmentId_idx" ON "LoyaltyEntry"("tenantId", "appointmentId");

-- CreateIndex
CREATE INDEX "LoyaltyReward_tenantId_customerId_idx" ON "LoyaltyReward"("tenantId", "customerId");

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyReward_tenantId_id_key" ON "LoyaltyReward"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyReward_tenantId_cardId_key" ON "LoyaltyReward"("tenantId", "cardId");

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyReward_tenantId_appointmentId_key" ON "LoyaltyReward"("tenantId", "appointmentId");

-- AddForeignKey
ALTER TABLE "LoyaltyCard" ADD CONSTRAINT "LoyaltyCard_customer_fkey" FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoyaltyCard" ADD CONSTRAINT "LoyaltyCard_program_fkey" FOREIGN KEY ("tenantId", "programId") REFERENCES "LoyaltyProgram"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoyaltyEntry" ADD CONSTRAINT "LoyaltyEntry_card_fkey" FOREIGN KEY ("tenantId", "cardId") REFERENCES "LoyaltyCard"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoyaltyEntry" ADD CONSTRAINT "LoyaltyEntry_appointment_fkey" FOREIGN KEY ("tenantId", "appointmentId") REFERENCES "Appointment"("tenantId", "id") ON DELETE SET NULL ("appointmentId") ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoyaltyReward" ADD CONSTRAINT "LoyaltyReward_customer_fkey" FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoyaltyReward" ADD CONSTRAINT "LoyaltyReward_card_fkey" FOREIGN KEY ("tenantId", "cardId") REFERENCES "LoyaltyCard"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoyaltyReward" ADD CONSTRAINT "LoyaltyReward_appointment_fkey" FOREIGN KEY ("tenantId", "appointmentId") REFERENCES "Appointment"("tenantId", "id") ON DELETE SET NULL ("appointmentId") ON UPDATE CASCADE;

-- Vocabularios fechados e valores possiveis, que o Prisma nao expressa.
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_loyaltyOptOut_check"
  CHECK (("loyaltyOptOutAt" IS NULL) = ("loyaltyOptOutBy" IS NULL)
    AND ("loyaltyOptOutBy" IS NULL OR "loyaltyOptOutBy" IN ('CUSTOMER', 'OWNER')));
ALTER TABLE "LoyaltyProgram" ADD CONSTRAINT "LoyaltyProgram_reward_check"
  CHECK (("rewardKind" = 'SERVICE' AND "rewardServiceId" IS NOT NULL)
    OR ("rewardKind" = 'DISCOUNT' AND "rewardServiceId" IS NULL AND "rewardAmount" > 0));
ALTER TABLE "LoyaltyProgram" ADD CONSTRAINT "LoyaltyProgram_values_check"
  CHECK ("stampsRequired" BETWEEN 3 AND 30 AND "onTimeBonus" BETWEEN 0 AND 5
    AND "expiryNoticeDays" BETWEEN 1 AND 180 AND "rewardValidDays" BETWEEN 7 AND 365);
ALTER TABLE "LoyaltyCard" ADD CONSTRAINT "LoyaltyCard_status_check"
  CHECK ("status" IN ('OPEN', 'COMPLETED', 'EXPIRED', 'MERGED'));
ALTER TABLE "LoyaltyEntry" ADD CONSTRAINT "LoyaltyEntry_kind_check"
  CHECK ("kind" IN ('VISIT', 'ON_TIME', 'WELCOME', 'MANUAL')
    AND ("kind" = 'MANUAL' OR "quantity" > 0) AND "quantity" <> 0);
ALTER TABLE "LoyaltyReward" ADD CONSTRAINT "LoyaltyReward_kind_check"
  CHECK ("kind" IN ('SERVICE', 'DISCOUNT'));

-- Uma regra vigente por negocio e um cartao aberto por cliente.
CREATE UNIQUE INDEX "LoyaltyProgram_current_key" ON "LoyaltyProgram"("tenantId") WHERE "endedAt" IS NULL;
CREATE UNIQUE INDEX "LoyaltyCard_open_key" ON "LoyaltyCard"("tenantId", "customerId") WHERE "status" = 'OPEN';
-- Um selo de cada tipo por atendimento, e uma visita por pessoa por dia, mesmo
-- com duas varreduras ao mesmo tempo. O que foi desfeito nao ocupa o lugar.
CREATE UNIQUE INDEX "LoyaltyEntry_appointment_kind_key" ON "LoyaltyEntry"("tenantId", "appointmentId", "kind")
  WHERE "voidedAt" IS NULL AND "appointmentId" IS NOT NULL;
CREATE UNIQUE INDEX "LoyaltyEntry_visit_day_key" ON "LoyaltyEntry"("tenantId", "attendedCustomerId", "visitDate")
  WHERE "kind" = 'VISIT' AND "voidedAt" IS NULL;

-- Isolamento entre negocios (D-246).
ALTER TABLE "LoyaltyProgram" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LoyaltyProgram" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "LoyaltyProgram"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
ALTER TABLE "LoyaltyCard" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LoyaltyCard" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "LoyaltyCard"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
ALTER TABLE "LoyaltyEntry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LoyaltyEntry" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "LoyaltyEntry"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
ALTER TABLE "LoyaltyReward" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LoyaltyReward" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "LoyaltyReward"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
