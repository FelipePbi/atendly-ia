-- Aditiva: campos opcionais do negocio (como chegar, estacionamento,
-- acessibilidade, formas de pagamento e Instagram).
ALTER TABLE "BusinessProfile"
  ADD COLUMN "directions" TEXT,
  ADD COLUMN "parking" TEXT,
  ADD COLUMN "accessibility" TEXT,
  ADD COLUMN "paymentMethods" TEXT,
  ADD COLUMN "instagram" TEXT;
