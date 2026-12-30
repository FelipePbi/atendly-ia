import Link from "next/link";

import type { ReferralInvitePage } from "@/data";
import { areaStyle } from "@/features/customer-area/areaPalette";
import { AreaCover, AreaScene } from "@/features/customer-area/AreaScene";
import { BrandName } from "@/features/customer-area/BrandName";
import { whatsappUrl } from "@/features/customer-area/customerAreaCopy";

import { invitedMessage } from "./referralCopy";

/**
 * O convite como a amiga o vê (D-249, D-262): o presente em primeiro lugar, e o
 * que é regra em letra miúda, numa linha só.
 */
export function ReferralInviteView({
  code,
  invite,
  preview = false,
}: {
  code: string;
  invite: ReferralInvitePage;
  /** Dentro do estúdio da profissional: não é a página principal. */
  preview?: boolean;
}) {
  const { businessName, offer, page, picture, showName, whatsappNumber } =
    invite;
  // O do link é outro, e na conversa parecia engano.
  const said = invite.shareCode ?? code;
  const Root = preview ? "div" : "main";
  return (
    <Root
      className="customer-area referral-invite"
      data-theme-area={page.theme}
      style={areaStyle(page)}
    >
      <AreaScene theme={page.theme} />
      {showName && <BrandName logo={null} name={businessName} />}
      <div className="referral-invite-main">
        <AreaCover
          contain={picture?.fit === "contain"}
          cover={picture?.image ?? null}
          theme={page.theme}
        />
        <h1>Você ganhou um presente</h1>
        <p className="referral-invite-offer">
          <span>Na sua primeira visita</span>
          <strong>{offer}</strong>
        </p>
        {whatsappNumber ? (
          <a
            className="area-btn"
            href={whatsappUrl(whatsappNumber, invitedMessage(businessName, said))}
            rel="noreferrer"
          >
            Marcar pelo WhatsApp
          </a>
        ) : (
          <p className="referral-invite-code">
            Fale com {(showName && businessName) || "o estúdio"} e diga este
            código: <strong>{said}</strong>
          </p>
        )}
      </div>
      <footer className="referral-invite-notes">
        {whatsappNumber && (
          <p>Envie a mensagem como está: ela registra o presente.</p>
        )}
        <p>Para quem ainda não é cliente, junto de um serviço pago.</p>
        <Link href="/politica-de-privacidade#fidelidade" target="_blank">
          Privacidade
        </Link>
      </footer>
    </Root>
  );
}
