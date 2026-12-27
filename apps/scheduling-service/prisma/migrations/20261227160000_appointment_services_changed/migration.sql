-- Edicao de atendimento ja marcado (2026-12-27, D-236). ADITIVA.
-- Evento proprio no historico: os servicos do atendimento mudaram.
ALTER TYPE "AppointmentEventType" ADD VALUE IF NOT EXISTS 'SERVICES_CHANGED';
