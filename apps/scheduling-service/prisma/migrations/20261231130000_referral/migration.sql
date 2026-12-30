-- Indique e ganhe (D-249): recompensa escolhida, convite de cada cliente e quem
-- veio por quem. ADITIVA: sem programa ligado, nada muda para ninguem.

CREATE TABLE "ReferralProgram" (
    "tenantId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "friendReward" JSONB NOT NULL,
    "referrerReward" JSONB NOT NULL,
    "rewardValidDays" INTEGER NOT NULL,
    "activatedAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "ReferralProgram_pkey" PRIMARY KEY ("tenantId"),
    CONSTRAINT "ReferralProgram_validDays_check" CHECK ("rewardValidDays" BETWEEN 7 AND 365)
);

-- O codigo do convite fica legivel: ele so mostra a oferta do negocio, e a
-- cliente precisa poder ver o mesmo convite de novo.
CREATE TABLE "ReferralInvite" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralInvite_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Referral" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "friendPhone" TEXT,
    "friendName" TEXT,
    "friendCustomerId" TEXT,
    "referrerId" TEXT,
    "claimedName" TEXT,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "friendReward" JSONB NOT NULL,
    "referrerReward" JSONB NOT NULL,
    "rewardValidDays" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3),
    "completedAppointmentId" TEXT,

    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Referral_source_check" CHECK ("source" IN ('LINK', 'CONVERSATION', 'OWNER')),
    CONSTRAINT "Referral_status_check" CHECK ("status" IN ('PENDING', 'CONFIRMED', 'COMPLETED', 'DISMISSED')),
    CONSTRAINT "Referral_friend_check" CHECK ("friendPhone" IS NOT NULL OR "friendCustomerId" IS NOT NULL),
    CONSTRAINT "Referral_self_check" CHECK ("friendCustomerId" IS NULL OR "referrerId" IS NULL OR "friendCustomerId" <> "referrerId")
);

CREATE UNIQUE INDEX "ReferralInvite_code_key" ON "ReferralInvite"("code");
CREATE UNIQUE INDEX "ReferralInvite_tenantId_customerId_key" ON "ReferralInvite"("tenantId", "customerId");
CREATE UNIQUE INDEX "Referral_tenantId_id_key" ON "Referral"("tenantId", "id");
-- Vale a primeira indicacao: uma por telefone e uma por pessoa.
CREATE UNIQUE INDEX "Referral_tenantId_friendPhone_key" ON "Referral"("tenantId", "friendPhone");
CREATE UNIQUE INDEX "Referral_tenantId_friendCustomerId_key" ON "Referral"("tenantId", "friendCustomerId");
CREATE INDEX "Referral_tenantId_referrerId_idx" ON "Referral"("tenantId", "referrerId");
CREATE INDEX "Referral_tenantId_status_idx" ON "Referral"("tenantId", "status");
CREATE INDEX "Referral_tenantId_completedAppointmentId_idx" ON "Referral"("tenantId", "completedAppointmentId");

ALTER TABLE "ReferralInvite" ADD CONSTRAINT "ReferralInvite_customer_fkey"
  FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_friend_fkey"
  FOREIGN KEY ("tenantId", "friendCustomerId") REFERENCES "Customer"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referrer_fkey"
  FOREIGN KEY ("tenantId", "referrerId") REFERENCES "Customer"("tenantId", "id") ON DELETE SET NULL ("referrerId") ON UPDATE CASCADE;

-- O premio da indicacao usa a mesma tabela e a mesma baixa do premio do cartao.
ALTER TABLE "LoyaltyReward" ALTER COLUMN "cardId" DROP NOT NULL;
ALTER TABLE "LoyaltyReward" ADD COLUMN "referralId" TEXT, ADD COLUMN "referralSide" TEXT;
ALTER TABLE "LoyaltyReward" DROP CONSTRAINT "LoyaltyReward_kind_check";
ALTER TABLE "LoyaltyReward" ADD CONSTRAINT "LoyaltyReward_kind_check"
  CHECK ("kind" IN ('SERVICE', 'DISCOUNT', 'TEXT'));
-- O lado fica mesmo quando a indicacao some: e ele que diz de onde veio.
ALTER TABLE "LoyaltyReward" ADD CONSTRAINT "LoyaltyReward_origin_check"
  CHECK (("cardId" IS NULL) = ("referralSide" IS NOT NULL)
    AND ("referralSide" IS NULL OR "referralSide" IN ('FRIEND', 'REFERRER')));
CREATE UNIQUE INDEX "LoyaltyReward_tenantId_referralId_referralSide_key" ON "LoyaltyReward"("tenantId", "referralId", "referralSide");
ALTER TABLE "LoyaltyReward" ADD CONSTRAINT "LoyaltyReward_referral_fkey"
  FOREIGN KEY ("tenantId", "referralId") REFERENCES "Referral"("tenantId", "id") ON DELETE SET NULL ("referralId") ON UPDATE CASCADE;

ALTER TABLE "LoyaltyEntry" ADD COLUMN "referralId" TEXT;
ALTER TABLE "LoyaltyEntry" DROP CONSTRAINT "LoyaltyEntry_kind_check";
ALTER TABLE "LoyaltyEntry" ADD CONSTRAINT "LoyaltyEntry_kind_check"
  CHECK ("kind" IN ('VISIT', 'ON_TIME', 'WELCOME', 'MANUAL', 'REFERRAL')
    AND ("kind" = 'MANUAL' OR "quantity" > 0) AND "quantity" <> 0);
CREATE INDEX "LoyaltyEntry_tenantId_referralId_idx" ON "LoyaltyEntry"("tenantId", "referralId");
ALTER TABLE "LoyaltyEntry" ADD CONSTRAINT "LoyaltyEntry_referral_fkey"
  FOREIGN KEY ("tenantId", "referralId") REFERENCES "Referral"("tenantId", "id") ON DELETE SET NULL ("referralId") ON UPDATE CASCADE;

-- Isolamento entre negocios (D-246).
ALTER TABLE "ReferralProgram" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReferralProgram" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ReferralProgram"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
ALTER TABLE "ReferralInvite" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReferralInvite" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "ReferralInvite"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
ALTER TABLE "Referral" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Referral" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "Referral"
  USING ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*')
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true) OR current_setting('app.tenant_id', true) = '*');
