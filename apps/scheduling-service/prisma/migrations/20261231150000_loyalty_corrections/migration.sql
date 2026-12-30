-- Correcoes da Fidelidade (D-250). ADITIVA.

-- Duas funcoes por conta: o cartao (`enabled`) e o indique e ganhe. Quem ja
-- tinha linha tinha as duas juntas.
ALTER TABLE "LoyaltyAccess" ADD COLUMN "referralEnabled" BOOLEAN;
UPDATE "LoyaltyAccess" SET "referralEnabled" = "enabled";
ALTER TABLE "LoyaltyAccess" ALTER COLUMN "referralEnabled" SET NOT NULL;

-- Selo posto a mao: o mesmo pedido, repetido por toque duplo ou rede lenta,
-- vale um. E selo cancelado guarda quem cancelou e por que.
ALTER TABLE "LoyaltyEntry" ADD COLUMN "requestKey" TEXT,
ADD COLUMN "voidedBy" TEXT,
ADD COLUMN "voidNote" TEXT;
CREATE UNIQUE INDEX "LoyaltyEntry_tenantId_requestKey_key" ON "LoyaltyEntry"("tenantId", "requestKey");
