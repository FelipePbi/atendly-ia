import { INVITE_LINK_MARK } from "../loyalty/customer-area-link.js";
import type { ConversationReferral } from "../scheduling-service/types.js";

/**
 * Indique e ganhe (D-249). A secao so existe para negocio com a indicacao
 * ligada, ou para quem veio por uma. Quem indicou nunca chega aqui: o modelo
 * nao pode contar o que nao sabe.
 */
export function buildReferralPrompt(
  referral: ConversationReferral | null,
): string[] {
  if (!referral) return [];
  const lines = [
    ...friendLines(referral),
    ...(referral.referrerOffer && referral.friendOffer
      ? inviterLines(referral, referral.friendOffer, referral.referrerOffer)
      : []),
  ];
  return lines.length > 0
    ? ["INDIQUE E GANHE (dados da agenda; use so o que esta aqui):", ...lines]
    : [];
}

function friendLines(referral: ConversationReferral): string[] {
  const { friendOffer, reward } = referral;
  if (!friendOffer) return [];
  switch (referral.status) {
    case "CONFIRMED":
      return [
        referral.friendKind === "STAMPS"
          ? `- Ela veio por indicacao e ganha: ${friendOffer}, depois da primeira visita.`
          : `- Ela veio por indicacao e ganha: ${friendOffer}, ja na primeira visita, junto de um servico pago.`,
        "- Se voce ainda nao falou disso, de as boas-vindas e conte o que ela ganha, em uma frase. A resposta continua curta e segue para o que ela pediu.",
        "- Voce nao sabe quem indicou. Se ela perguntar, diga so que ela veio pelo convite, sem citar nome.",
        ...(reward
          ? [
              `- Quando ela for marcar, chame use_loyalty_reward com rewardId ${reward.id} antes de consultar ou preparar o horario; nao precisa perguntar se ela quer usar.`,
            ]
          : []),
      ];
    case "PENDING":
      return [
        `- Ela disse quem indicou, e o nome ja esta anotado. Falta a profissional conferir; depois disso ela ganha: ${friendOffer}.`,
        "- Se voce ainda nao falou disso, diga em uma frase que anotou a indicacao e que a profissional vai conferir. Nao prometa o beneficio, nao diga se a pessoa citada e cliente e nao chame ask_owner por isso.",
        "- O agendamento segue normalmente, sem esperar essa resposta.",
      ];
    case "ELIGIBLE":
      return [
        `- Cliente nova que vem por indicacao ganha: ${friendOffer}. Nao ofereca isso nem pergunte se alguem indicou.`,
        "- Se ela disser que alguem indicou e der o nome, chame register_referral com o nome que ela escreveu. Se ela nao der o nome, pergunte uma vez quem foi.",
      ];
    default:
      return [];
  }
}

function inviterLines(
  referral: ConversationReferral,
  friendOffer: string,
  referrerOffer: string,
): string[] {
  return referral.inviterId
    ? [
        `- Ela pode convidar amigas: a amiga nova ganha ${friendOffer}, e ela ganha ${referrerOffer} depois que a amiga vier pela primeira vez.`,
        `- So fale disso se ela perguntar ou quiser indicar alguem. Para mandar o convite, escreva ${INVITE_LINK_MARK} no lugar do link, exatamente assim; o sistema troca pelo convite dela. Nunca escreva outro endereco.`,
        "- Nao diga se uma amiga ja veio nem quem ela e. Se ela disser que falta um premio de indicacao, chame ask_owner.",
      ]
    : [
        `- Se ela perguntar da indicacao: quem ja e cliente ganha ${referrerOffer} quando uma amiga nova vem pela primeira vez.`,
      ];
}

/** Amostra fixa para a versao do prompt (`derivePromptVersion`). */
export const STABLE_REFERRAL_SAMPLES: ConversationReferral[] = (
  ["CONFIRMED", "PENDING", "ELIGIBLE", "NONE"] as const
).map((status) => ({
  status,
  friendOffer: "stable-sample",
  friendKind: "DISCOUNT",
  referrerOffer: "stable-sample",
  inviterId: status === "NONE" ? "stable-sample" : null,
  reward:
    status === "CONFIRMED"
      ? {
          id: "stable-sample",
          name: "stable-sample",
          kind: "DISCOUNT",
          serviceId: null,
          amount: 1,
          expiresOn: "2026-01-01",
          reservedFor: null,
        }
      : null,
}));
