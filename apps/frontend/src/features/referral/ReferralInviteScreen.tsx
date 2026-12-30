"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { BffHttpError, type ReferralInvitePage } from "@/data";
import { areaStyle } from "@/features/customer-area/areaPalette";
import { AreaCover, AreaScene } from "@/features/customer-area/AreaScene";
import { whatsappUrl } from "@/features/customer-area/customerAreaCopy";
import { BusinessLogoImage } from "@/features/loyalty/BusinessLogo";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { useHashCode } from "@/shared/runtime/useHashCode";

import { invitedMessage } from "./referralCopy";

type State =
  | { status: "error" }
  | { status: "invalid" }
  | { status: "loading" }
  | { invite: ReferralInvitePage; status: "ready" };

/** O convite aberto pela amiga (D-249): a oferta e o botão do WhatsApp. */
export function ReferralInviteScreen() {
  const code = useHashCode();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; state: State } | null>(
    null,
  );
  const key = `${attempt}:${code ?? ""}`;

  useEffect(() => {
    if (!code) return;
    const controller = new AbortController();
    const show = (state: State) => {
      if (!controller.signal.aborted) setLoaded({ key, state });
    };
    getProductServices()
      .loyalty.referralInvitePage(code, controller.signal)
      .then((invite) => show({ invite, status: "ready" }))
      .catch((caught: unknown) =>
        show({
          status:
            caught instanceof BffHttpError && caught.status === 404
              ? "invalid"
              : "error",
        }),
      );
    return () => controller.abort();
  }, [code, key]);

  const state: State =
    code === ""
      ? { status: "invalid" }
      : loaded?.key === key
        ? loaded.state
        : { status: "loading" };

  if (state.status === "ready" && code) {
    const { businessLogo, businessName, offer, page, whatsappNumber } = state.invite;
    return (
      <main
        className="customer-area is-message referral-invite"
        data-theme-area={page.theme}
        style={areaStyle(page)}
      >
        <AreaScene theme={page.theme} />
        <div>
          <AreaCover cover={null} theme={page.theme} />
          <BusinessLogoImage logo={businessLogo} />
          {businessName && <p>{businessName}</p>}
          <h1>Você ganhou um convite</h1>
          <p className="referral-invite-offer">
            <span>Na sua primeira visita</span>
            <strong>{offer}</strong>
          </p>
          {whatsappNumber ? (
            <>
              <a
                className="area-btn"
                href={whatsappUrl(
                  whatsappNumber,
                  invitedMessage(businessName, code),
                )}
                rel="noreferrer"
              >
                Marcar pelo WhatsApp
              </a>
              <p>
                A mensagem já vai pronta. Envie como está: é ela que registra o
                convite.
              </p>
            </>
          ) : (
            <p>
              Fale com {businessName || "o estúdio"} e diga este convite:{" "}
              <strong>{code}</strong>
            </p>
          )}
          <p>Vale para quem ainda não é cliente, junto de um serviço pago.</p>
          <Link href="/politica-de-privacidade#fidelidade" target="_blank">
          Privacidade
        </Link>
        </div>
      </main>
    );
  }
  return (
    <main className="customer-area is-message">
      {state.status === "loading" && <p role="status">Abrindo o convite...</p>}
      {state.status === "invalid" && (
        <>
          <h1>Este convite não vale mais</h1>
          <p>Peça outro para quem mandou.</p>
        </>
      )}
      {state.status === "error" && (
        <div role="alert">
          <h1>Não foi possível abrir</h1>
          <p>Confira sua internet e tente de novo.</p>
          <button
            className="area-btn"
            onClick={() => setAttempt((value) => value + 1)}
            type="button"
          >
            Tentar de novo
          </button>
        </div>
      )}
    </main>
  );
}
