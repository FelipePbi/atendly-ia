"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";

import { BffHttpError, type CustomerArea } from "@/data";
import { BusinessLogoImage } from "@/features/loyalty/BusinessLogo";
import { StampCard } from "@/features/loyalty/StampCard";
import { shareMessage } from "@/features/referral/referralCopy";
import { Icon } from "@/shared/icons/Icon";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { useHashCode } from "@/shared/runtime/useHashCode";

import {
  bookMessage,
  changeMessage,
  fullDate,
  leaveMessage,
  servicesLabel,
  visitDay,
  visitTime,
  whatsappUrl,
} from "./customerAreaCopy";

type Visit = CustomerArea["upcoming"][number];
type State =
  | { status: "error" }
  | { status: "invalid" }
  | { status: "loading" }
  | { area: CustomerArea; status: "ready" };

/**
 * Página da cliente (D-247), só de consulta. Tudo que mexe na agenda abre o
 * WhatsApp do negócio com a mensagem pronta: quem tiver o link não muda nada
 * por aqui.
 */
export function CustomerAreaScreen() {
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
      .loyalty.customerArea(code, controller.signal)
      .then((area) => show({ area, status: "ready" }))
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

  if (state.status === "ready") return <Area area={state.area} />;
  return (
    <main className="customer-area is-message">
      {state.status === "loading" && (
        <p role="status">Abrindo sua área...</p>
      )}
      {state.status === "invalid" && (
        <>
          <h1>Este link não abre mais</h1>
          <p>Peça o link novo pelo WhatsApp de quem atende você.</p>
        </>
      )}
      {state.status === "error" && (
        <div role="alert">
          <h1>Não foi possível abrir</h1>
          <p>Confira sua internet e tente de novo.</p>
          <button
            className="btn btn-primary"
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

function Area({ area }: { area: CustomerArea }) {
  const { businessName, card, rewards, whatsappNumber } = area;
  const chat = (message: string) =>
    whatsappNumber ? whatsappUrl(whatsappNumber, message) : null;
  // Só com a indicação ligada, a página não fala de cartão.
  const hasCard = area.cardEnabled || card !== null;
  return (
    <main className="customer-area">
      <header>
        <BusinessLogoImage logo={area.businessLogo} />
        {businessName && <p>{businessName}</p>}
        <h1>{area.customerName ? `Oi, ${area.customerName}` : "Sua área"}</h1>
      </header>

      {(hasCard || rewards.length > 0) && (
      <section aria-labelledby="area-card">
        <h2 id="area-card">{hasCard ? "Cartão fidelidade" : "Seus prêmios"}</h2>
        {card ? (
          <>
            <StampCard
              businessName={businessName || "Cartão fidelidade"}
              color={area.cardColor}
              logo={area.businessLogo}
              rewardName={card.rewardName}
              stamps={card.stamps}
              stampsRequired={card.stampsRequired}
            />
            <p className="customer-area-note">
              {card.visitsLeft === 1
                ? "Falta 1 visita para o prêmio, voltando no prazo."
                : `Faltam ${card.visitsLeft} visitas para o prêmio, voltando no prazo.`}{" "}
              {card.stamps > 0 &&
                (card.expiringSoon ? (
                  <strong>
                    Seus selos vencem em {fullDate(card.expiresOn)}. Uma visita
                    até lá mantém o cartão.
                  </strong>
                ) : (
                  <>Os selos valem até {fullDate(card.expiresOn)}.</>
                ))}
            </p>
          </>
        ) : (
          rewards.length === 0 && (
            <p className="customer-area-note">
              Seu próximo cartão começa na próxima visita.
            </p>
          )
        )}
        {rewards.length > 0 && (
          <ul className="customer-area-rewards">
            {rewards.map((reward, index) => (
              <li key={index}>
                <Icon name="gift" />
                <span>
                  <strong>{reward.name}</strong>
                  <span>
                    {reward.reservedFor
                      ? `Reservado para ${visitDay(reward.reservedFor)}`
                      : `Prêmio liberado, vale até ${fullDate(reward.expiresOn)}`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      )}

      <section aria-labelledby="area-upcoming">
        <h2 id="area-upcoming">Próximos horários</h2>
        {area.upcoming.length === 0 ? (
          <p className="customer-area-note">Você não tem horário marcado.</p>
        ) : (
          <ul className="customer-area-visits">
            {area.upcoming.map((visit, index) => (
              <VisitRow key={index} visit={visit}>
                <ChatLink
                  href={chat(changeMessage(businessName, "remarcar", visit))}
                  label={`Remarcar ${visitDay(visit.date)}`}
                >
                  Remarcar
                </ChatLink>
                <ChatLink
                  href={chat(changeMessage(businessName, "cancelar", visit))}
                  label={`Cancelar ${visitDay(visit.date)}`}
                >
                  Cancelar
                </ChatLink>
              </VisitRow>
            ))}
          </ul>
        )}
        {whatsappNumber && (
          <>
            <a
              className="btn btn-primary"
              href={whatsappUrl(whatsappNumber, bookMessage(businessName))}
              rel="noreferrer"
              target="_blank"
            >
              Marcar horário
            </a>
            <p className="customer-area-note">
              Os botões abrem o WhatsApp{businessName && ` de ${businessName}`}{" "}
              com a mensagem pronta. Tudo se resolve na conversa.
            </p>
          </>
        )}
      </section>

      {area.referral && (
        <Invite businessName={businessName} referral={area.referral} />
      )}

      {area.history.length > 0 && (
        <section aria-labelledby="area-history">
          <h2 id="area-history">Últimas visitas</h2>
          <ul className="customer-area-visits">
            {area.history.map((visit, index) => (
              <VisitRow key={index} past visit={visit}>
                <ChatLink
                  href={chat(bookMessage(businessName, visit))}
                  label={`Marcar ${servicesLabel(visit)} de novo`}
                >
                  Marcar de novo
                </ChatLink>
              </VisitRow>
            ))}
          </ul>
        </section>
      )}

      <footer>
        {whatsappNumber && (
          <a
            href={whatsappUrl(
              whatsappNumber,
              leaveMessage(businessName, hasCard),
            )}
            rel="noreferrer"
            target="_blank"
          >
            Não quero mais participar
          </a>
        )}
        <Link href="/politica-de-privacidade#fidelidade" target="_blank">
          Privacidade
        </Link>
      </footer>
    </main>
  );
}

/** Convidar abre o WhatsApp dela, sem número: ela escolhe para quem mandar. */
function Invite({
  businessName,
  referral,
}: {
  businessName: string;
  referral: NonNullable<CustomerArea["referral"]>;
}) {
  const { came, friendOffer, inviteUrl, referrerOffer, shareCode } = referral;
  const message = shareMessage({
    businessName,
    friendOffer,
    inviteUrl,
    shareCode,
  });
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(shareCode);
      setCopied(true);
    } catch {
      // Sem permissão para copiar, o código continua na tela para ela digitar.
    }
  }
  return (
    <section aria-labelledby="area-referral">
      <h2 id="area-referral">Indique uma amiga</h2>
      <p className="customer-area-note">
        {friendOffer === referrerOffer ? (
          <>
            Vocês duas ganham: <strong>{friendOffer}</strong>. Ela na primeira
            visita, e você depois que ela vier.
          </>
        ) : (
          <>
            Ela ganha na primeira visita: <strong>{friendOffer}</strong>. Você
            ganha depois que ela vier: <strong>{referrerOffer}</strong>.
          </>
        )}
      </p>
      <div className="referral-code">
        <span>Seu código</span>
        <strong>{shareCode}</strong>
        <button onClick={() => void copy()} type="button">
          {copied ? "Copiado" : "Copiar código"}
        </button>
      </div>
      <p className="customer-area-note">
        Sua amiga diz esse código na conversa
        {businessName ? ` com ${businessName}` : ""}, ou abre o convite.
      </p>
      <a
        className="btn btn-secondary"
        href={`https://wa.me/?text=${encodeURIComponent(message)}`}
        rel="noreferrer"
        target="_blank"
      >
        Convidar pelo WhatsApp
      </a>
      <p className="customer-area-note">
        {came === 0
          ? "Vale para amigas que ainda não são clientes."
          : came === 1
            ? "1 amiga já veio pelo seu convite."
            : `${came} amigas já vieram pelo seu convite.`}
      </p>
    </section>
  );
}

function VisitRow({
  children,
  past = false,
  visit,
}: {
  children: ReactNode;
  past?: boolean;
  visit: Visit;
}) {
  return (
    <li>
      <span>
        <strong>
          {past
            ? fullDate(visit.date)
            : `${visitDay(visit.date)}, às ${visitTime(visit.time)}`}
        </strong>
        <span>
          {servicesLabel(visit)}
          {visit.person ? ` · ${visit.person}` : ""}
        </span>
      </span>
      <span className="customer-area-actions">{children}</span>
    </li>
  );
}

/** Sem número do negócio não há para onde ir: o botão não aparece. */
function ChatLink({
  children,
  href,
  label,
}: {
  children: ReactNode;
  href: string | null;
  label: string;
}) {
  if (!href) return null;
  return (
    <a aria-label={label} href={href} rel="noreferrer" target="_blank">
      {children}
    </a>
  );
}
