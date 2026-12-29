-- Momentos em que o link pessoal ja foi mandado no lembrete (D-247): primeira
-- vez, a uma visita do premio e premio liberado. Cada um acontece uma vez.
ALTER TABLE "CustomerAreaLink" ADD COLUMN "announced" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
