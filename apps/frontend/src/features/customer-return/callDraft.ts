import type { ReturnKind } from "@/data";

/**
 * O que ela já escolheu em Chamar clientes, guardado enquanto ajusta o ritmo
 * nas configurações. Sem isso, "Ajustar" na última etapa devolvia a lista toda
 * marcada, e quem ela tinha desmarcado podia ser aprovada sem querer (revisão
 * de 2026-12-25). Vive só na memória da página e vale para uma volta.
 */
export interface CallDraft {
  days: number | null;
  kind: ReturnKind;
  step: 1 | 2 | 3 | 4;
  unchecked: string[];
  week: "this" | "next";
}

let draft: CallDraft | null = null;

export function readCallDraft(): CallDraft | null {
  return draft;
}

export function saveCallDraft(value: CallDraft): void {
  draft = value;
}

export function clearCallDraft(): void {
  draft = null;
}
