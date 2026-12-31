import type { AreaAction, AreaPart, AreaVisitItem } from "@/data";

import { dayMonth } from "./loyaltyCopy";

/** Como a profissional lê um acesso à página da cliente (D-260). */

const REACH: Record<AreaPart, string> = {
  CARD: "Viu só o início",
  END: "Viu a página inteira",
  HISTORY: "Viu até as últimas visitas",
  REFERRAL: "Viu até a indicação",
  UPCOMING: "Viu até os próximos horários",
};

/** Até onde ela rolou. As partes vêm na ordem da página. */
export function reachLabel(parts: readonly AreaPart[]): string {
  return REACH[parts.at(-1) ?? "CARD"];
}

const ACTIONS: Record<AreaAction, string> = {
  BOOK: "Marcar horário",
  CANCEL: "Cancelar horário",
  CHANGE: "Remarcar",
  COPY_CODE: "Copiar código",
  INVITE: "Enviar presente",
  LEAVE: "Não quero mais participar",
  OWN_PHOTO: "Usar minha foto",
  RECAP: "Retrospectiva",
  SHARE: "Compartilhar story",
  STORY: "Criar story",
};

/** O toque só abre a conversa: não diz que ela marcou ou cancelou. */
export function touchedLabel(actions: readonly AreaAction[]): string {
  if (actions.length === 0) return "não tocou em nenhum botão";
  const names = actions.map((action) => `“${ACTIONS[action]}”`);
  const last = names.pop();
  return `tocou em ${names.length > 0 ? `${names.join(", ")} e ` : ""}${last}`;
}

const localDate = (value: Date) =>
  [
    value.getFullYear(),
    String(value.getMonth() + 1).padStart(2, "0"),
    String(value.getDate()).padStart(2, "0"),
  ].join("-");

/** "hoje, às 14h20", "ontem, às 9h05", "28/12, às 19h00". */
export function openedLabel(openedAt: string, now = new Date()): string {
  const opened = new Date(openedAt);
  const date = localDate(opened);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const day =
    date === localDate(now)
      ? "hoje"
      : date === localDate(yesterday)
        ? "ontem"
        : dayMonth(date);
  return `${day}, às ${opened.getHours()}h${String(opened.getMinutes()).padStart(2, "0")}`;
}

export function visitDetail(visit: AreaVisitItem): string {
  return `${reachLabel(visit.parts)} e ${touchedLabel(visit.actions)}`;
}
