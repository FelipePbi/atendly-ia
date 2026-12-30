"use client";

import clsx from "clsx";
import Link from "next/link";
import {
  type CSSProperties,
  Fragment,
  type ReactNode,
  useMemo,
  useState,
} from "react";

import type { AreaAction, CardDesign, CustomerArea } from "@/data";
import { maskOf } from "@/features/loyalty/design/CardBackdrop";
import { StampCard } from "@/features/loyalty/StampCard";
import { shareMessage } from "@/features/referral/referralCopy";
import { Icon } from "@/shared/icons/Icon";

import { areaStyle } from "./areaPalette";
import { AreaBadge, AreaCover, AreaRibbon, AreaScene } from "./AreaScene";
import { BrandName } from "./BrandName";
import {
  bookMessage,
  changeMessage,
  dayNumber,
  fullDate,
  leaveMessage,
  monthShort,
  servicesLabel,
  untilLabel,
  visitDay,
  visitTime,
  weekdayName,
  whatsappUrl,
} from "./customerAreaCopy";
import type { useCustomerPhoto } from "./CustomerPhoto";
import { useAreaMotion } from "./useAreaMotion";

type Visit = CustomerArea["upcoming"][number];

/**
 * A página da cliente (D-247, D-254), só de consulta. O tema muda a composição
 * e o movimento; o que se lê e o que se toca são os mesmos em todos.
 */
export function CustomerAreaView({
  area,
  night,
  onRecap,
  photo,
  preview = false,
}: {
  area: CustomerArea;
  /** Dia ou noite, quando a página tem os dois (D-271). */
  night?: boolean;
  /** Abre a retrospectiva (D-267); a prévia do estúdio não a tem. */
  onRecap?: () => void;
  /** A foto da cliente, quando a profissional a deixa no topo (D-263). */
  photo?: ReturnType<typeof useCustomerPhoto>;
  /** Dentro do estúdio da profissional: não é a página principal. */
  preview?: boolean;
}) {
  const { appearance, businessName, card, rewards, whatsappNumber } = area;
  const { color, theme } = appearance.page;
  const root = useAreaMotion();
  const style = useMemo(() => areaStyle({ color, night, theme }), [color, night, theme]);
  const chat = (message: string) =>
    whatsappNumber ? whatsappUrl(whatsappNumber, message) : null;
  // Só com a indicação ligada, a página não fala de cartão.
  const hasCard = area.cardEnabled || card !== null;
  const next = area.upcoming[0];
  const Root = preview ? "div" : "main";
  return (
    <Root
      className="customer-area"
      data-sky={night === undefined ? undefined : night ? "night" : "day"}
      data-theme-area={theme}
      ref={root as never}
      style={style}
    >
      <AreaScene theme={theme} />
      <header className="area-hero" data-scroll="leave">
        <BrandName logo={area.businessLogo} name={businessName} />
        <AreaCover
          cover={
            appearance.heroPhoto === "customer"
              ? (photo?.shown?.photo ?? null)
              : appearance.cover
          }
          person={appearance.heroPhoto === "customer"}
          theme={theme}
        />
        <h1
          style={
            {
              "--name-length": Math.max(4, area.customerName?.length ?? 4),
            } as CSSProperties
          }
        >
          <span className="area-hello">
            {area.customerName ? "Oi," : "Sua"}
          </span>{" "}
          <span className="area-who">{area.customerName ?? "área"}</span>
        </h1>
        {next && (
          <p className="area-next">
            <Icon name="calendar" />
            <span>
              {next.person ? `O horário de ${next.person}` : "Seu horário"} é{" "}
              <strong>{untilLabel(next.date)}</strong>, às{" "}
              {visitTime(next.time)}
            </span>
          </p>
        )}
        {(theme === "atelier" || theme === "vivid") && (
          <AreaBadge text="Feito para você" />
        )}
      </header>
      {area.recap && onRecap && (
        <button
          className="area-recap"
          data-act="RECAP"
          onClick={onRecap}
          type="button"
        >
          <b aria-hidden="true">{area.recap.year}</b>
          <span>
            <strong>Sua retrospectiva</strong>
            Veja como foi o seu ano
          </span>
          <Icon name="chevron-right" />
        </button>
      )}
      {theme === "vivid" && <AreaRibbon text="Que bom te ver" />}

      {(hasCard || rewards.length > 0) && (
        <section aria-labelledby="area-card" className="area-cards">
          {card ? (
            <div className="area-stage" data-scroll="pin">
              <div className="area-stage-pin">
                <span aria-hidden="true" className="area-rings">
                  <i />
                  <i />
                  <i />
                </span>
                <h2 data-part="CARD" id="area-card">
                  <Words text="Cartão fidelidade" />
                </h2>
                <div className="area-stage-card">
                  <StampCard
                    animated
                    art={appearance.art}
                    businessName={businessName || "Cartão fidelidade"}
                    design={appearance.card}
                    logo={area.businessLogo}
                    rewardName={card.rewardName}
                    stamps={card.stamps}
                    stampsRequired={card.stampsRequired}
                  />
                </div>
                <Progress card={card} />
                <p className="customer-area-note">
                  {card.visitsLeft === 1
                    ? "Falta 1 visita para o prêmio, voltando no prazo."
                    : `Faltam ${card.visitsLeft} visitas para o prêmio, voltando no prazo.`}{" "}
                  {card.stamps > 0 &&
                    (card.expiringSoon ? (
                      <strong>
                        Seus selos vencem em {fullDate(card.expiresOn)}. Uma
                        visita até lá mantém o cartão.
                      </strong>
                    ) : (
                      <>Os selos valem até {fullDate(card.expiresOn)}.</>
                    ))}
                </p>
              </div>
            </div>
          ) : (
            <>
              <h2 data-part="CARD" data-reveal="" id="area-card">
                <Words text={hasCard ? "Cartão fidelidade" : "Seus prêmios"} />
              </h2>
              {rewards.length === 0 && (
                <p className="customer-area-note">
                  Seu próximo cartão começa na próxima visita.
                </p>
              )}
            </>
          )}
          {rewards.length > 0 && (
            <ul className="customer-area-rewards" data-reveal="">
              {rewards.map((reward, index) => (
                <li
                  key={index}
                  style={{ "--item-order": index } as CSSProperties}
                >
                  <span aria-hidden="true" className="area-gift">
                    <Icon name="gift" />
                    <Confetti />
                  </span>
                  <span className="area-item-text">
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

      <section aria-labelledby="area-upcoming" data-reveal="">
        <Drift emblem={appearance.card.emblem} side="right" />
        <h2 data-part="UPCOMING" id="area-upcoming">
          <Words text="Próximos horários" />
        </h2>
        {area.upcoming.length === 0 ? (
          <p className="customer-area-note">Você não tem horário marcado.</p>
        ) : (
          <ul className="customer-area-visits">
            {area.upcoming.map((visit, index) => (
              <VisitRow key={index} order={index} visit={visit}>
                <ChatLink
                  act="CHANGE"
                  href={chat(changeMessage(businessName, "remarcar", visit))}
                  label={`Remarcar ${visitDay(visit.date)}`}
                >
                  Remarcar
                </ChatLink>
                <ChatLink
                  act="CANCEL"
                  href={chat(changeMessage(businessName, "cancelar", visit))}
                  label={`Cancelar ${visitDay(visit.date)}`}
                >
                  Cancelar
                </ChatLink>
              </VisitRow>
            ))}
          </ul>
        )}
        {whatsappNumber && next && (
          <p className="customer-area-note">
            Os botões abrem o WhatsApp com a mensagem pronta. Tudo se resolve
            na conversa.
          </p>
        )}
      </section>

      {area.referral && (
        <Invite referral={area.referral} />
      )}

      {area.history.length > 0 && (
        <section aria-labelledby="area-history" data-reveal="">
          <Drift emblem={appearance.card.emblem} side="left" />
          <h2 data-part="HISTORY" id="area-history">
            <Words text="Últimas visitas" />
          </h2>
          <ul className="customer-area-visits is-past" data-scroll="line">
            {area.history.map((visit, index) => (
              <VisitRow key={index} order={index} past visit={visit}>
                <ChatLink
                  act="BOOK"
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

      <p className="area-farewell" data-part="END" data-scroll="in">
        <Words
          text={`Até ${next ? weekdayName(next.date) : "a próxima"}${area.customerName ? `, ${area.customerName}` : ""}.`}
        />
      </p>

      {whatsappNumber && (
        <div className="area-dock">
          <a
            className="area-btn"
            data-act="BOOK"
            href={whatsappUrl(whatsappNumber, bookMessage(businessName))}
            rel="noreferrer"
            target="_blank"
          >
            <Icon name="calendar" />
            Marcar horário
          </a>
        </div>
      )}
      <footer>
        {whatsappNumber && (
          <a
            data-act="LEAVE"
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
    </Root>
  );
}

/** Título em palavras, para cada uma subir no seu tempo. Lê-se inteiro. */
function Words({ text }: { text: string }) {
  const words = text.split(" ");
  return words.map((word, index) => (
    <Fragment key={index}>
      {index > 0 && " "}
      <span
        className="area-word"
        style={
          { "--word": index, "--words": words.length } as CSSProperties
        }
      >
        <span>{word}</span>
      </span>
    </Fragment>
  ));
}

/** A ilustração do cartão dela, enorme, atravessando o fundo ao rolar. */
function Drift({
  emblem,
  side,
}: {
  emblem: CardDesign["emblem"];
  side: "left" | "right";
}) {
  return (
    <span
      aria-hidden="true"
      className={`area-drift is-${side}`}
      data-scroll="pass"
    >
      <span style={maskOf(
          `emblem-${emblem === "none" || emblem === "own" ? "bloom" : emblem}`,
        )} />
    </span>
  );
}

/** Quanto falta, numa linha que se enche. O texto ao lado diz o mesmo. */
function Progress({ card }: { card: NonNullable<CustomerArea["card"]> }) {
  const part = Math.min(1, card.stamps / card.stampsRequired);
  return (
    <div
      aria-hidden="true"
      className="area-progress"
      style={{ "--part": part } as CSSProperties}
    >
      <span />
      <Icon name="gift" />
    </div>
  );
}

const PIECES = Array.from({ length: 12 }, (_, index) => index);

function Confetti() {
  return (
    <span className="area-confetti">
      {PIECES.map((piece) => (
        <i key={piece} style={{ "--piece": piece } as CSSProperties} />
      ))}
    </span>
  );
}

/** Convidar abre o WhatsApp dela, sem número: ela escolhe para quem mandar. */
function Invite({
  referral,
}: {
  referral: NonNullable<CustomerArea["referral"]>;
}) {
  const { came, friendOffer, inviteUrl, referrerOffer, shareCode } = referral;
  const message = shareMessage(inviteUrl);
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
    <section
      aria-labelledby="area-referral"
      className="area-invite"
      data-reveal=""
      data-scroll="in"
    >
      <span
        aria-hidden="true"
        className="area-ornament"
        style={maskOf("corner-floral")}
      />
      <h2 data-part="REFERRAL" id="area-referral">
        <Words text="Indique uma amiga" />
      </h2>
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
        <button
          className={clsx(copied && "is-copied")}
          data-act="COPY_CODE"
          onClick={() => void copy()}
          type="button"
        >
          {copied && <Icon name="check" />}
          {copied ? "Copiado" : "Copiar código"}
        </button>
      </div>
      <p className="customer-area-note">
        Sua amiga diz esse código na conversa, ou abre o presente.
      </p>
      <a
        className="area-btn is-quiet"
        data-act="INVITE"
        href={`https://wa.me/?text=${encodeURIComponent(message)}`}
        rel="noreferrer"
        target="_blank"
      >
        Enviar presente pelo WhatsApp
      </a>
      <p className="customer-area-note">
        {came === 0
          ? "Vale para amigas que ainda não são clientes."
          : came === 1
            ? "1 amiga já veio pelo seu presente."
            : `${came} amigas já vieram pelo seu presente.`}
      </p>
    </section>
  );
}

function VisitRow({
  children,
  order,
  past = false,
  visit,
}: {
  children: ReactNode;
  order: number;
  past?: boolean;
  visit: Visit;
}) {
  return (
    <li
      data-scroll={past ? undefined : "in"}
      style={
        {
          "--item-order": order,
          "--item-side": order % 2 ? 1 : -1,
        } as CSSProperties
      }
    >
      <span aria-hidden="true" className="area-day">
        <b>{dayNumber(visit.date)}</b>
        <small>{monthShort(visit.date)}</small>
      </span>
      <span className="area-item-text">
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
  act,
  children,
  href,
  label,
}: {
  act: AreaAction;
  children: ReactNode;
  href: string | null;
  label: string;
}) {
  if (!href) return null;
  return (
    <a
      aria-label={label}
      data-act={act}
      href={href}
      rel="noreferrer"
      target="_blank"
    >
      {children}
    </a>
  );
}
