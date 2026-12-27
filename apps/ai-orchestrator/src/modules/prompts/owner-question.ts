/**
 * Pergunta a profissional (D-237, pedido de 2026-12-27).
 *
 * A cliente pede algo fora do padrao que so a profissional decide. Antes a IA
 * negava sozinha ("depois do horario, nao atendo") e a profissional nem ficava
 * sabendo; passar a conversa inteira para ela seria demais para um sim ou nao.
 */

export interface OwnerQuestionPromptItem {
  question: string;
  answer: "NO" | "YES" | null;
  answerText: string | null;
  grantedDate: string | null;
  grantedTime: string | null;
}

export function buildOwnerQuestionPrompt(
  questions: readonly OwnerQuestionPromptItem[],
): string[] {
  if (questions.length === 0) return [];
  const lines = ["PERGUNTAS QUE VOCE JA FEZ A PROFISSIONAL NESTA CONVERSA:"];
  for (const item of questions) {
    if (item.answer === null) {
      lines.push(
        `- "${item.question}": ela ainda nao respondeu. Se a cliente cobrar, diga em uma frase que ainda esta confirmando. Nao responda por ela, nao pergunte de novo e siga com os outros assuntos.`,
      );
      continue;
    }
    lines.push(
      `- "${item.question}": ela respondeu ${item.answer === "YES" ? "SIM" : "NAO"}, e a cliente ja recebeu: "${item.answerText ?? ""}". Vale so para esta cliente e este caso. Nao pergunte de novo.`,
    );
    if (item.answer === "YES" && item.grantedDate && item.grantedTime) {
      lines.push(
        `- Horario liberado so para esta cliente: ${item.grantedDate} as ${item.grantedTime}, mesmo fora do horario de atendimento. Se ela aceitar, chame get_availability com startDate ${item.grantedDate}, days 1 e preferredTime ${item.grantedTime}, e siga com create_appointment (ou reschedule_appointment) nesse horario. Nenhum outro horario fora do expediente foi liberado.`,
      );
    }
  }
  return lines;
}

/** Amostra fixa para a versao do prompt (`derivePromptVersion`). */
export const STABLE_OWNER_QUESTION_SAMPLE: OwnerQuestionPromptItem[] = [
  {
    question: "stable-sample",
    answer: null,
    answerText: null,
    grantedDate: null,
    grantedTime: null,
  },
  {
    question: "stable-sample",
    answer: "YES",
    answerText: "stable-sample",
    grantedDate: "2026-01-02",
    grantedTime: "20:00",
  },
];
