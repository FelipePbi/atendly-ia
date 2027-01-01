import { dayLabel, shortTime } from "../../lib/business-calendar.js";
import { offersTimes, spokenTimes } from "../assistant/reply-review.js";
import type { ReplyButton } from "../channel/ports/WhatsAppProvider.js";

/**
 * Horarios oferecidos pela IA em botoes de toque (D-284).
 *
 * O texto continua com os horarios: se o celular nao mostrar os botoes, a
 * cliente responde escrevendo, como sempre.
 */

/** O WhatsApp aceita ate 3; com um so, nao ha o que escolher. */
const MIN_BUTTONS = 2;
const MAX_BUTTONS = 3;

const BUTTON_ID = /^horario:(\d{4}-\d{2}-\d{2}):(\d{2}:\d{2})$/u;

export interface OfferedSlot {
  date: string;
  startTime: string;
}

/**
 * Botoes dos horarios que o texto oferece, todos de um dia so e todos livres na
 * consulta deste turno. Em qualquer outro caso, nenhum: o texto sai sozinho.
 */
export function timeButtonsFor(
  text: string,
  slots: readonly OfferedSlot[],
): ReplyButton[] {
  if (!offersTimes(text)) return [];
  const days = new Set(
    [...text.matchAll(/\b(\d{2})\/(\d{2})\b/gu)].map(
      (match) => `${match[2]}-${match[1]}`,
    ),
  );
  if (days.size !== 1) return [];
  const [day] = days;
  const date = slots.find((slot) => slot.date.slice(5) === day)?.date;
  if (!date) return [];
  const free = new Set(
    slots
      .filter((slot) => slot.date === date)
      .map((slot) => slot.startTime.slice(0, 5)),
  );
  const times = spokenTimes(text).filter((time) => free.has(time));
  if (times.length < MIN_BUTTONS || times.length > MAX_BUTTONS) return [];
  return times.map((time) => ({
    id: `horario:${date}:${time}`,
    label: shortTime(time),
  }));
}

/**
 * O toque como texto, com o dia: "terça (05/01) às 14h". So "14h", vindo de uma
 * mensagem antiga, viraria o horario de outro dia.
 */
export function timeButtonText(id: string): string | null {
  const match = BUTTON_ID.exec(id);
  return match ? `${dayLabel(match[1])} às ${shortTime(match[2])}` : null;
}
