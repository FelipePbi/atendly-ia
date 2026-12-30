-- Retrospectiva da cliente (D-267). `recapEnabled` e a liberacao da
-- administracao; `recapHidden`, a escolha da profissional. Nasce desligada.
ALTER TABLE "LoyaltyAccess"
  ADD COLUMN "recapEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "recapHidden" BOOLEAN NOT NULL DEFAULT false;

-- Dois toques novos na pagina: abrir a retrospectiva e criar o story.
ALTER TABLE "CustomerAreaVisit" DROP CONSTRAINT "CustomerAreaVisit_actions_check";
ALTER TABLE "CustomerAreaVisit" ADD CONSTRAINT "CustomerAreaVisit_actions_check"
  CHECK ("actions" <@ ARRAY['RECAP', 'STORY', 'BOOK', 'CHANGE', 'CANCEL', 'COPY_CODE', 'INVITE', 'LEAVE']);
