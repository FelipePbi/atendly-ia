-- Dois toques novos na retrospectiva (D-274): por uma foto propria, e
-- compartilhar ou baixar o story. A lista so cresce; nada gravado muda.
ALTER TABLE "CustomerAreaVisit" DROP CONSTRAINT "CustomerAreaVisit_actions_check";
ALTER TABLE "CustomerAreaVisit" ADD CONSTRAINT "CustomerAreaVisit_actions_check"
  CHECK ("actions" <@ ARRAY['RECAP', 'STORY', 'OWN_PHOTO', 'SHARE', 'BOOK', 'CHANGE', 'CANCEL', 'COPY_CODE', 'INVITE', 'LEAVE']);
