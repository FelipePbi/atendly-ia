import { useCallback, useRef } from "react";

import type { Appointment } from "@/data";
import {
  schedulingRefusalCode,
  schedulingRefusalDetails,
} from "@/data/http/schedulingRefusal";

import { newIdempotencyKey } from "./holdSession";
import { requestError } from "./occupancy";

/**
 * A mesma chave de idempotência enquanto o pedido for o mesmo (revisão de
 * 2026-12-25). Cada toque usava uma chave nova: se a primeira tentativa tinha
 * gravado e só a resposta se perdeu, a segunda ouvia "Nada foi agendado" ou
 * marcava outra vez. Com a mesma chave, o servidor devolve o que já foi feito.
 * Mudar qualquer dado do pedido troca a chave.
 */
export function useAttemptKey(): (request: unknown) => string {
  const attempt = useRef<{ key: string; request: string } | null>(null);
  return useCallback((request) => {
    const fingerprint = JSON.stringify(request);
    if (attempt.current?.request !== fingerprint) {
      attempt.current = { key: newIdempotencyKey(), request: fingerprint };
    }
    return attempt.current.key;
  }, []);
}

/**
 * Frase própria para as recusas em que a pessoa precisa saber o motivo
 * (revisão de 2026-12-25). O resto fica com a frase padrão da tela.
 */
export function bookingError(caught: unknown, fallback: string): string {
  switch (schedulingRefusalCode(caught)) {
    case "APPOINTMENT_CANCELLED":
      return "Este agendamento já foi cancelado.";
    case "APPOINTMENT_CANCEL_INVALID":
    case "APPOINTMENT_RESCHEDULE_INVALID":
      return finishedMessage(schedulingRefusalDetails(caught).status);
    case "APPOINTMENT_NOT_FOUND":
      return "Não encontramos este agendamento. Ele pode ter sido apagado.";
    case "SERVICE_INACTIVE":
    case "SERVICE_NOT_FOUND":
    case "SERVICE_NEEDS_REVIEW":
      return "Um dos serviços não está mais disponível para agendar. Escolha outro serviço.";
    default:
      return requestError(caught, fallback);
  }
}

/**
 * Sem telefone não sai lembrete nem aviso, e a tela prometia os dois (revisão
 * de 2026-12-25). Cliente ainda não lida não afirma nada.
 */
export function customerHasPhone(appointment: Appointment): boolean {
  return !appointment.customer || Boolean(appointment.customer.phone?.trim());
}

export const NO_PHONE_NOTICE =
  "Sem telefone cadastrado: esta cliente não recebe lembrete nem aviso.";

/** Só um atendimento confirmado é remarcado ou cancelado (2026-12-25). */
export function canChangeBooking(status: string): boolean {
  return ["CONFIRMED", "SCHEDULED"].includes(status.toUpperCase());
}

/** Por que um atendimento que já terminou não é remarcado nem cancelado. */
export function closedBookingMessage(status: string): string {
  return status.toUpperCase() === "CANCELLED"
    ? "Este agendamento já foi cancelado."
    : finishedMessage(status);
}

function finishedMessage(status: unknown): string {
  return String(status).toUpperCase() === "NO_SHOW"
    ? "A falta deste atendimento já foi registrada. Ele não pode mais ser remarcado nem cancelado."
    : "Este atendimento já foi concluído. Ele não pode mais ser remarcado nem cancelado. Se a cliente não veio, registre a falta no menu “•••” do agendamento.";
}
