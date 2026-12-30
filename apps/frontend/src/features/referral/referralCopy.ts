import type { Referral, ReferralReward } from "@/data";
import { loyaltyErrorCode } from "@/features/loyalty/loyaltyCopy";

/** "Desconto de R$ 20", "Hidratação grátis". */
export function offerText(reward: Pick<ReferralReward, "kind" | "name">): string {
  return reward.kind === "SERVICE" ? `${reward.name} grátis` : reward.name;
}

export function personName(name: string | null): string {
  return name?.trim() || "Cliente sem nome";
}

/** O texto que a profissional publica: não há disparo. */
export function referralAnnouncement(input: {
  friendOffer: string;
  referrerOffer: string;
}): string {
  const same = input.friendOffer === input.referrerOffer;
  return same
    ? `Indique uma amiga e vocês duas ganham: ${input.friendOffer}! Ela usa na primeira visita, e você depois que ela vier. Quer o seu convite? Me chama no WhatsApp 💛`
    : `Indique uma amiga! Ela ganha na primeira visita: ${input.friendOffer}. E você ganha depois que ela vier: ${input.referrerOffer}. Quer o seu convite? Me chama no WhatsApp 💛`;
}

/** Mensagem que a cliente manda para a amiga, com o convite no fim. */
export function shareMessage(input: {
  businessName: string;
  friendOffer: string;
  inviteUrl: string;
  shareCode: string;
}): string {
  const where = input.businessName ? ` no ${input.businessName}` : "";
  return [
    `Você ganhou um presente${where}! 🎁`,
    `Na sua primeira visita: ${input.friendOffer}.`,
    "",
    `É só abrir: ${input.inviteUrl}`,
    `Ou diga o código ${input.shareCode} quando for marcar.`,
  ].join("\n");
}

/** Mensagem pronta da amiga. A IA reconhece o convite pelo código do fim. */
export function invitedMessage(businessName: string, code: string): string {
  const greeting = businessName ? `Oi, ${businessName}!` : "Oi!";
  return `${greeting} Recebi um convite e quero marcar um horário. Convite: ${code}`;
}

export function statusLabel(referral: Referral): string {
  return referral.status === "COMPLETED" ? "Já veio" : "Ainda não veio";
}

export function referralError(caught: unknown, fallback: string): string {
  switch (loyaltyErrorCode(caught)) {
    case "REFERRAL_ALREADY_REGISTERED":
      return "Essa pessoa já tem uma indicação registrada. Vale a primeira.";
    case "REFERRAL_CODE_NOT_FOUND":
      return "Não encontrei esse código. Confira os números ou busque pelo nome.";
    case "REFERRAL_FRIEND_NOT_NEW":
      return "Ela já era cliente. Só dá para anotar até 30 dias depois da primeira visita.";
    case "REFERRAL_SELF":
      return "Quem indica precisa ser outra pessoa, fora do mesmo cartão e do mesmo telefone.";
    case "REFERRAL_NOT_REGISTERED":
      return "Esta indicação mudou enquanto a tela estava aberta. Confira de novo.";
    case "REFERRAL_NOT_ENABLED":
      return "O indique e ganhe está desligado.";
    case "LOYALTY_NOT_ENABLED":
      return "Para dar selos, ligue o cartão fidelidade antes.";
    case "LOYALTY_NOT_PARTICIPATING":
      return "Esta cliente está fora da fidelidade.";
    case "LOYALTY_REWARD_SERVICE_INACTIVE":
      return "O serviço escolhido está desativado. Escolha outro.";
    default:
      return fallback;
  }
}
