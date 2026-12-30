import { AREA_LINK_MARK } from "../loyalty/customer-area-link.js";
import type { ConversationLoyalty } from "../scheduling-service/types.js";

/**
 * Cartão fidelidade de quem escreve (D-247). A seção só existe para negócio com
 * Fidelidade ligada e cliente que participa ou pediu para sair. Os números vêm
 * da agenda; o modelo não calcula selo nem promete prêmio.
 */
export function buildLoyaltyPrompt(
  cards: readonly ConversationLoyalty[],
): string[] {
  if (cards.length === 0) return [];
  const active = cards.filter((card) => card.participates);
  if (active.length === 0) {
    return [
      "CARTAO FIDELIDADE:",
      "- Esta cliente pediu para sair do cartao fidelidade. Nao fale dele por conta propria. Se ela quiser voltar, chame set_loyalty_participation com participates true; os selos dela continuam guardados.",
    ];
  }
  // Cartao desligado e so premio de indicacao: nada de selo para falar.
  const hasCard = active.some((card) => card.card || card.cardEnabled !== false);
  const rewards = active.flatMap((card) => card.rewards);
  // Conta so com a indicacao: ela esta aqui para poder sair, e nao ha o que
  // contar de cartao nem de premio.
  if (!hasCard && rewards.length === 0) return [LEAVE_RULE];
  const free = rewards.filter((reward) => !reward.reservedFor);
  return [
    hasCard
      ? "CARTAO FIDELIDADE DESTA CLIENTE (dados da agenda; use so o que esta aqui):"
      : "PREMIOS DESTA CLIENTE (dados da agenda; use so o que esta aqui):",
    ...active.flatMap((card) => cardLines(card)),
    ...(free.length > 0
      ? [
          "- Ha premio para usar: quando ela for marcar um horario, pergunte uma vez, junto da escolha do horario, se quer usar nessa visita. Se ela aceitar, chame use_loyalty_reward com o rewardId antes de consultar ou preparar o horario; o tempo e o valor entram sozinhos.",
          "- E um premio por visita, sempre junto de um servico pago. Se ela nao quiser usar agora, ele continua guardado ate a validade.",
          "- Para usar em um horario que ja esta marcado, chame ask_owner.",
        ]
      : []),
    ...(free.length > 1
      ? [
          `- Ela tem mais de um premio: deixe ela escolher e diga que ${free[0].name} vence primeiro.`,
        ]
      : []),
    ...(active.some((card) => card.card?.visitsLeft === 1)
      ? [
          "- Falta 1 visita para o premio: comente isso uma vez, em uma frase, quando ela marcar ou perguntar do cartao.",
        ]
      : []),
    ...(hasCard ? cardRules() : [NO_PROMISE]),
  ];
}

/** Pediu a retrospectiva junto de outro assunto (D-267). */
export function buildRecapPrompt(requested: boolean): string[] {
  return requested
    ? [
        "RETROSPECTIVA:",
        "- Ela pediu a retrospectiva dela. O sistema ja responde isso antes da sua mensagem. Nao fale da retrospectiva nem diga que nao sabe o que e; responda so o resto do que ela escreveu.",
      ]
    : [];
}

const LEAVE_RULE =
  "- Se ela disser que nao quer mais participar da fidelidade, chame set_loyalty_participation com participates false na hora, sem perguntar o motivo, e confirme em uma frase que ela saiu.";

const NO_PROMISE =
  "- Nao fale do cartao em toda mensagem e nao prometa selo, premio, desconto ou prazo que nao esteja aqui.";

function cardRules(): string[] {
  return [
    `- Se ela perguntar do cartao, dos selos ou dos premios, responda em uma frase com os dados acima. Se ela quiser ver o cartao, escreva ${AREA_LINK_MARK} no lugar do link, exatamente assim; o sistema troca pelo link dela. Nunca escreva outro endereco.`,
    NO_PROMISE,
    "- Voce nao da nem tira selo e nao muda a validade. Se ela disser que falta selo ou que o cartao esta errado, chame ask_owner.",
    "- Se ela disser que nao quer mais participar do cartao fidelidade, chame set_loyalty_participation com participates false na hora, sem perguntar o motivo, e confirme em uma frase que ela saiu e que os selos ficam guardados se quiser voltar.",
  ];
}

function cardLines(loyalty: ConversationLoyalty): string[] {
  const { card } = loyalty;
  const name = loyalty.customerName?.trim() || "a cliente";
  return [
    ...(card || loyalty.cardEnabled !== false
      ? [cardLine(name, card)]
      : []),
    ...loyalty.rewards.map((reward) =>
      reward.reservedFor
        ? `- Premio ja reservado para ${shortDate(reward.reservedFor)}: ${reward.name}.`
        : `- Premio liberado${reward.origin === "REFERRAL" ? " por indicacao" : ""}: ${reward.name} (rewardId ${reward.id}), vale ate ${shortDate(reward.expiresOn)}.`,
    ),
  ];
}

function cardLine(name: string, card: ConversationLoyalty["card"]): string {
  return card
      ? `- Cartao de ${name}: ${card.stamps} de ${card.stampsRequired} selos. Completo, ganha: ${card.rewardName}. ${card.visitsLeft === 1 ? "Falta 1 visita" : `Faltam ${card.visitsLeft} visitas`}, voltando no prazo.${card.expiringSoon ? ` Sem visita ate ${shortDate(card.expiresOn)}, os selos vencem.` : ""}`
      : `- Cartao de ${name}: o proximo comeca na proxima visita.`;
}

function shortDate(date: string): string {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

/** Amostra fixa para a versao do prompt (`derivePromptVersion`). */
export const STABLE_LOYALTY_SAMPLES: ConversationLoyalty[][] = [
  [
    {
      customerId: "stable-sample",
      customerName: "stable-sample",
      participates: true,
      card: {
        stamps: 1,
        stampsRequired: 2,
        visitsLeft: 1,
        rewardName: "stable-sample",
        expiresOn: "2026-01-01",
        expiringSoon: true,
      },
      rewards: [1, 2].map((id) => ({
        id: `stable-sample-${id}`,
        name: "stable-sample",
        kind: "SERVICE",
        serviceId: "stable-sample",
        amount: null,
        expiresOn: "2026-01-01",
        reservedFor: null,
      })),
    },
  ],
  [
    {
      customerId: "stable-sample",
      customerName: null,
      participates: false,
      card: null,
      rewards: [],
    },
  ],
];
