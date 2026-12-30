import type { Metadata } from "next";
import { headers } from "next/headers";

import { readInvite } from "@/features/referral/invitePreview";
import { ReferralInviteScreen } from "@/features/referral/ReferralInviteScreen";

interface Props {
  params: Promise<{ code: string }>;
}

/**
 * Convite do Indique e ganhe com o código no caminho (D-262): o que vem depois
 * do `#` nunca chega ao WhatsApp, e a prévia saía igual para todo negócio. O
 * código não é segredo — abre só a oferta, e nada aqui diz de quem é.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const incoming = await headers();
  const invite = await readInvite(code, incoming.get("x-forwarded-for"));
  const business = invite?.showName ? invite.businessName.trim() : "";
  const title = business
    ? `Você ganhou um presente · ${business}`
    : "Você ganhou um presente";
  const description = invite
    ? `${invite.offer} na sua primeira visita. Toque para abrir.`
    : "Um benefício na sua primeira visita.";
  const host = incoming.get("x-forwarded-host") ?? incoming.get("host");
  const scheme = incoming.get("x-forwarded-proto") ?? "http";
  return {
    description,
    metadataBase: host ? new URL(`${scheme}://${host}`) : undefined,
    openGraph: {
      description,
      images: [
        {
          height: 630,
          type: "image/jpeg",
          url: `/i/${encodeURIComponent(code)}/previa.jpg`,
          width: 1200,
        },
      ],
      locale: "pt_BR",
      siteName: business || "Avenly",
      title,
      type: "website",
    },
    referrer: "no-referrer",
    robots: { follow: false, index: false },
    title: { absolute: title },
    twitter: { card: "summary_large_image" },
  };
}

export default async function ReferralInviteByCodePage({ params }: Props) {
  const { code } = await params;
  return <ReferralInviteScreen code={code} />;
}
