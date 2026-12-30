import type { Metadata } from "next";

import { ReferralInviteScreen } from "@/features/referral/ReferralInviteScreen";

/**
 * Convite do Indique e ganhe (D-249) no endereço antigo, com o código depois do
 * `#`: os que já foram enviados continuam abrindo. Os novos usam `/i/<código>`.
 */
export const metadata: Metadata = {
  title: "Você ganhou um presente",
  description: "Um benefício na sua primeira visita.",
  referrer: "no-referrer",
  robots: { follow: false, index: false },
};

export default function ReferralInvitePage() {
  return <ReferralInviteScreen />;
}
