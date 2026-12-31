"use client";

import clsx from "clsx";
import { type CSSProperties, type PointerEvent, useId, useMemo } from "react";

import type { CardDesign } from "@/data";

import { BusinessLogoImage } from "./BusinessLogo";
import { CardBackdrop } from "./design/CardBackdrop";
import { CardEmblem } from "./design/CardEmblem";
import { CardFrame } from "./design/CardFrame";
import { cardLayout } from "./design/cardLayout";
import { cardColors, cardStyle } from "./design/cardPalette";
import { Stamp } from "./design/Stamp";
import { businessInitials } from "./loyaltyCopy";

/** O metal dos selos, que o desenho deles busca pelo `id`. */
export function FoilGradient({
  foil,
  id,
}: {
  foil: readonly string[];
  id: string;
}) {
  return (
    <svg aria-hidden="true" className="lcard-defs" height="0" width="0">
      <linearGradient
        gradientUnits="userSpaceOnUse"
        id={id}
        spreadMethod="reflect"
        x1="0"
        x2="58"
        y1="0"
        y2="34"
      >
        {foil.map((stop, index) => (
          <stop
            key={index}
            offset={`${(index * 100) / (foil.length - 1)}%`}
            stopColor={stop}
          />
        ))}
      </linearGradient>
    </svg>
  );
}

/** `useId` traz sinais que não servem dentro de `url(#…)`. */
export function useFoilId(): string {
  return `foil-${useId().replace(/[^\w-]/gu, "")}`;
}

/** Cada linha já cabe; o espaço entre elas é para quem ouve a tela. */
function Lines({ lines }: { lines: readonly string[] }) {
  return lines.map((line, index) => (
    <span key={index}>
      {index > 0 && " "}
      {line}
    </span>
  ));
}

const DUST = Array.from({ length: 7 }, (_, index) => index);

/** Quantos por linha: até 6 numa só, e de 5 a 10 nas maiores. */
export function stampColumns(required: number): number {
  const rows = required <= 6 ? 1 : required <= 16 ? 2 : 3;
  return Math.ceil(required / rows);
}

/**
 * O cartão como a cliente vê (D-254): fundo, moldura, ilustração, logo e selos,
 * em camadas. As medidas acompanham a largura dele, então a miniatura da
 * galeria é o próprio cartão, menor.
 */
export function StampCard({
  animated = false,
  art = null,
  businessName,
  className,
  design,
  logo,
  rewardName,
  stamps,
  stampsRequired,
}: {
  /** Vivo: luz em volta e por dentro, selos carimbados, e acompanha o dedo. */
  animated?: boolean;
  /** Imagem dela no lugar da ilustração, se `emblem` for `own`. */
  art?: string | null;
  /** Iniciais do selo e, se ela quiser, a marca d'água. */
  businessName: string;
  className?: string;
  design: CardDesign;
  logo?: string | null;
  rewardName: string;
  stamps: number;
  stampsRequired: number;
}) {
  const foilId = useFoilId();
  const { base, foil, lettering, tint } = design;
  const colors = useMemo(
    () => cardColors({ base, foil, lettering, tint }),
    [base, foil, lettering, tint],
  );
  const initials = businessInitials(businessName);
  const logoPlace = design.logoPlace;
  const showLogo = Boolean(logo) && logoPlace !== "hidden";
  const { showCount, showName, showReward } = design;
  // A última escolha vale: pôr a logo no centro tira a ilustração, e vice-versa.
  const logoOnTop = showLogo && logoPlace === "center";
  const hasArt =
    logoOnTop || (design.emblem === "own" ? Boolean(art) : design.emblem !== "none");
  const layout = useMemo(
    () =>
      cardLayout(design, {
        businessName,
        hasArt,
        rewardName,
        logo: logoOnTop ? "center" : showLogo ? "side" : "none",
      }),
    [businessName, design, hasArt, logoOnTop, rewardName, showLogo],
  );

  function tilt(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    const { style } = event.currentTarget;
    style.setProperty("--tilt-x", `${(0.5 - y) * 14}deg`);
    style.setProperty("--tilt-y", `${(x - 0.5) * 16}deg`);
    style.setProperty("--light-x", `${x * 100}%`);
    style.setProperty("--light-y", `${y * 100}%`);
    event.currentTarget.dataset.touched = "true";
  }
  function rest(event: PointerEvent<HTMLDivElement>) {
    for (const name of ["--tilt-x", "--tilt-y"])
      event.currentTarget.style.removeProperty(name);
    delete event.currentTarget.dataset.touched;
  }

  return (
    <div
      className={clsx("stamp-card", animated && "is-animated", className)}
      onPointerCancel={animated ? rest : undefined}
      onPointerLeave={animated ? rest : undefined}
      onPointerMove={animated ? tilt : undefined}
      style={cardStyle(colors, foilId)}
    >
      {animated && (
        <span aria-hidden="true" className="card-aura">
          <span />
        </span>
      )}
      <div
        className="lcard"
        data-art-align={design.artAlign}
        data-frame={design.frame}
        data-lettering={design.lettering}
        data-logo={showLogo ? logoPlace : "none"}
        data-rows={Math.ceil(stampsRequired / stampColumns(stampsRequired))}
        data-text-align={design.textAlign}
        style={layout.style}
      >
        <FoilGradient foil={colors.foil} id={foilId} />
        <span aria-hidden="true" className="lcard-ground">
          <CardBackdrop kind={design.backdrop} />
        </span>
        <span aria-hidden="true" className="lcard-veil" />
        <CardFrame kind={design.frame} />
        {showName && businessName && (
          <span
            aria-hidden="true"
            className="lcard-mark"
          >
            <Lines lines={layout.mark} />
          </span>
        )}
        <div className="lcard-body">
          <div className="lcard-head">
            {showLogo && !logoOnTop && (
              <span className="lcard-logo">
                <BusinessLogoImage logo={logo} />
              </span>
            )}
            {hasArt && (
              <div className="lcard-art">
                {logoOnTop ? (
                  <span className="lcard-logo">
                    <BusinessLogoImage logo={logo} />
                  </span>
                ) : (
                  <CardEmblem
                    art={art}
                    kind={design.emblem}
                    tint={design.artTint}
                  />
                )}
              </div>
            )}
            <div className="lcard-words">
              <span className="lcard-title">
                <Lines lines={layout.title} />
              </span>
              {design.tagline && (
                <span className="lcard-name">{design.tagline}</span>
              )}
            </div>
          </div>
          <div
            aria-label={`${stamps} de ${stampsRequired} selos`}
            className="lcard-stamps"
            role="img"
            style={
              {
                "--stamp-columns": stampColumns(stampsRequired),
                "--stamp-total": Math.max(1, stamps),
              } as CSSProperties
            }
          >
            {Array.from({ length: stampsRequired }, (_, index) => (
              <span
                className={clsx("stamp", index < stamps && "is-on")}
                key={index}
                style={{ "--stamp-order": index } as CSSProperties}
              >
                {/* O lugar vazio, à espera do carimbo que vem por cima. */}
                {animated && index < stamps && (
                  <span className="stamp-ghost">
                    <Stamp
                      design={design}
                      filled={false}
                      initials={initials}
                      last={index === stampsRequired - 1}
                      number={index + 1}
                    />
                  </span>
                )}
                <Stamp
                  design={design}
                  filled={index < stamps}
                  initials={initials}
                  last={index === stampsRequired - 1}
                  number={index + 1}
                />
              </span>
            ))}
          </div>
          {(showCount || showReward) && (
            <p className="lcard-foot">
              {showCount && (
                <span className="lcard-count">
                  {stamps} de {stampsRequired} selos
                </span>
              )}{" "}
              {showReward && (
                <strong className="lcard-reward">
                  <Lines lines={layout.reward} />
                </strong>
              )}
            </p>
          )}
        </div>
        <span aria-hidden="true" className="lcard-light" />
        {animated && <span aria-hidden="true" className="lcard-gleam" />}
        {animated && <span aria-hidden="true" className="card-beam" />}
      </div>
      {animated && (
        <span aria-hidden="true" className="card-dust">
          {DUST.map((speck) => (
            <i key={speck} style={{ "--speck": speck } as CSSProperties} />
          ))}
        </span>
      )}
    </div>
  );
}
