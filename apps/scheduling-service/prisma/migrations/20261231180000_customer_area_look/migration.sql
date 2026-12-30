-- Modelo e cor que a cliente escolheu para a propria pagina (D-265). Nulos:
-- vale o que a profissional definiu. Fica no link, que segue o mesmo quando o
-- codigo e trocado.
ALTER TABLE "CustomerAreaLink" ADD COLUMN "lookTheme" TEXT, ADD COLUMN "lookColor" TEXT;
ALTER TABLE "CustomerAreaLink" ADD CONSTRAINT "CustomerAreaLink_look_check" CHECK (
  ("lookTheme" IS NULL AND "lookColor" IS NULL)
  OR ("lookTheme" ~ '^[a-z]{1,20}$' AND "lookColor" ~ '^#[0-9a-fA-F]{6}$'
    AND "lookTheme" IS NOT NULL AND "lookColor" IS NOT NULL)
);
