import {
  schedulingRefusalCode,
  schedulingRefusalDetails,
} from "@/data/http/schedulingRefusal";

import { requestError } from "./occupancy";

/** O bloqueio cobre atendimento marcado: a tela diz qual, em vez de um aviso solto. */
export function isAppointmentConflict(caught: unknown): boolean {
  return schedulingRefusalCode(caught) === "TIME_BLOCK_APPOINTMENT_CONFLICT";
}

/**
 * Texto das recusas de bloqueio, série e exceção, pelo código. O servidor fala
 * inglês, e a pessoa lia "The block series rule produces no occurrence."
 * (revisão de 2026-12-25). Código sem texto aqui cai em `requestError`.
 */
export function blockRefusalText(caught: unknown, fallback: string): string {
  const details = schedulingRefusalDetails(caught);
  switch (schedulingRefusalCode(caught)) {
    case "AVAILABILITY_EXCEPTION_DUPLICATE":
      return details.available === true
        ? "Este horário extra já está liberado nesta data."
        : "Este dia já está fechado.";
    case "BLOCK_SERIES_EMPTY":
      return "Nenhum dos dias escolhidos cai entre o início e o término. Escolha outros dias ou termine mais tarde.";
    case "BLOCK_SERIES_NOT_FOUND":
      return "Esta repetição já foi encerrada. Você ainda pode mover ou remover só esta data.";
    case "BLOCK_SERIES_TOO_LONG":
      return typeof details.cap === "number"
        ? `São no máximo ${details.cap} datas por vez. Termine mais cedo ou escolha menos dias.`
        : "São datas demais de uma vez. Termine mais cedo ou escolha menos dias.";
    case "INVALID_AVAILABILITY_RANGE":
      return "O fim deve ser posterior ao início.";
    case "TIME_BLOCK_NOT_FOUND":
      return "Este bloqueio já não existe mais.";
    default:
      return requestError(caught, fallback);
  }
}
