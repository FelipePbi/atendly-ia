import type { Metadata } from "next";

import { ReferralInviteScreen } from "@/features/referral/ReferralInviteScreen";

/**
 * Convite do Indique e ganhe (D-249): a página que a amiga abre. O código vem
 * depois do `#`, e nada aqui diz de quem é o convite.
 */
export const metadata: Metadata = {
  title: "Você recebeu um convite",
  description: "Um benefício na sua primeira visita.",
  referrer: "no-referrer",
  robots: { follow: false, index: false },
};

export default function ReferralInvitePage() {
  return <ReferralInviteScreen />;
}
