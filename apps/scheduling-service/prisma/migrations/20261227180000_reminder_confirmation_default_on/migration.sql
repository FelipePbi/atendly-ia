-- O lembrete passa a pedir confirmacao por padrao (2026-12-27, D-238).
-- So o padrao de linhas novas muda: a escolha ja gravada de cada negocio fica.
ALTER TABLE "ReminderSettings" ALTER COLUMN "confirmationEnabled" SET DEFAULT true;
