import {
  knownPerson,
  likelyServices,
  nextSentence,
  spokenServices,
} from "../assistant/known-customer.js";
import type { CustomerHistory } from "../scheduling-service/types.js";

/**
 * O costume de quem escreve (D-281). Sem historico, sem secao. Com mais de uma
 * pessoa no numero, a IA pergunta para quem e antes de supor o servico.
 */
export function buildCustomerHistoryPrompt(
  history: readonly CustomerHistory[],
): string[] {
  const known = history.filter(
    (person) => person.next || likelyServices(person).length > 0,
  );
  if (known.length === 0) return [];
  const single = knownPerson(known) !== null;
  return [
    "Historico da cliente na agenda:",
    ...known.map((person) => {
      const likely = spokenServices(likelyServices(person));
      return [
        `- ${person.name ?? "Cliente"}:`,
        likely
          ? person.usual
            ? `costuma fazer ${likely}.`
            : `na ultima visita fez ${likely}.`
          : "",
        person.next ? `Proximo horario: ${nextSentence(person)}` : "",
      ]
        .filter(Boolean)
        .join(" ");
    }),
    single
      ? "- Ela ja e cliente. Se pedir horario sem dizer o servico, nunca pergunte qual servico: ofereca o de cima com Seria pra <servico>, certo? e siga para o dia. E um palpite: se ela disser outro servico, siga o que ela disse, e so marque depois que ela confirmar."
      : "- Este numero e de mais de uma pessoa. Se pedirem horario sem dizer para quem, pergunte para quem e antes de supor o servico; depois ofereca o dela com Seria pra <servico>, certo?",
    ...(known.some((person) => person.next)
      ? [
          "- Se ela pedir para marcar e ja tiver proximo horario, diga qual e antes de oferecer outro, e pergunte se quer manter esse ou marcar mais um. Diga isso uma vez so na conversa. Nao mude nem cancele esse horario sem ela pedir.",
        ]
      : []),
  ];
}

const SAMPLE: CustomerHistory = {
  customerId: "stable-sample",
  name: "stable-sample",
  last: { date: "2000-01-01", services: ["stable-sample"] },
  usual: ["stable-sample"],
  next: { date: "2000-01-08", startTime: "10:00", services: [] },
};

/** Amostras do hash da versao do prompt: uma pessoa e mais de uma. */
export const STABLE_HISTORY_SAMPLES: CustomerHistory[][] = [
  [SAMPLE],
  [SAMPLE, { ...SAMPLE, usual: null, next: null }],
];
