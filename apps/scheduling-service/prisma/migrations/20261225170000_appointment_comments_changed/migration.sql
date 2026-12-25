-- Observacao do agendamento editavel depois de marcado (revisao de 2026-12-25).
--
-- ADITIVA. A coluna `Appointment.comments` ja existia e so era escrita na
-- criacao e no cancelamento. Muda apenas o historico, que ganha o tipo proprio.
ALTER TYPE "AppointmentEventType" ADD VALUE IF NOT EXISTS 'COMMENTS_CHANGED';
