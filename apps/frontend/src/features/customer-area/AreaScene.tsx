import type { CSSProperties } from "react";

import type { AreaDesign } from "@/data";
import { maskOf } from "@/features/loyalty/design/CardBackdrop";
import { seeded, sparkle } from "@/features/loyalty/design/shapes";

/**
 * O cenário de cada página (D-254): o que se mexe atrás do conteúdo e a arte
 * que entra no lugar da foto de capa. Tudo decorativo, fora da leitura de tela.
 */
const STARS = (() => {
  const next = seeded(515);
  return Array.from({ length: 46 }, (_, index) => ({
    delay: `${(next() * 5).toFixed(1)}s`,
    left: `${(next() * 100).toFixed(1)}%`,
    size: `${(1 + next() * 2).toFixed(1)}px`,
    top: `${(next() * 100).toFixed(1)}%`,
    twinkle: index % 3 === 0,
  }));
})();
const FALLING = (() => {
  const next = seeded(88);
  return Array.from({ length: 11 }, () => ({
    delay: `${(-next() * 18).toFixed(1)}s`,
    left: `${(next() * 100).toFixed(1)}%`,
    size: `${(10 + next() * 14).toFixed(0)}px`,
    speed: `${(13 + next() * 9).toFixed(1)}s`,
    sway: `${(18 + next() * 40).toFixed(0)}px`,
  }));
})();

export function AreaScene({ theme }: { theme: AreaDesign["theme"] }) {
  switch (theme) {
    case "nocturne":
      return (
        <div aria-hidden="true" className="area-scene">
          <span className="area-aurora is-one" />
          <span className="area-aurora is-two" />
          <span className="area-aurora is-three" />
          <span className="area-comet" />
          {STARS.map((star) => (
            <i
              className={star.twinkle ? "area-star is-twinkle" : "area-star"}
              key={star.left + star.top}
              style={{
                animationDelay: star.delay,
                height: star.size,
                left: star.left,
                top: star.top,
                width: star.size,
              }}
            />
          ))}
        </div>
      );
    case "garden":
      return (
        <div aria-hidden="true" className="area-scene">
          {FALLING.map((petal) => (
            <i
              className="area-petal"
              key={petal.left}
              style={
                {
                  "--petal-sway": petal.sway,
                  animationDelay: petal.delay,
                  animationDuration: petal.speed,
                  height: petal.size,
                  left: petal.left,
                  width: petal.size,
                } as CSSProperties
              }
            />
          ))}
        </div>
      );
    case "atelier":
      return (
        <div aria-hidden="true" className="area-scene">
          <span className="area-shade" style={maskOf("shade")} />
          <span className="area-hair is-left" />
          <span className="area-hair is-right" />
        </div>
      );
    default:
      return (
        <div aria-hidden="true" className="area-scene">
          {["one", "two", "three"].map((name) => (
            <span
              className={`area-pearl is-${name}`}
              data-scroll="pass"
              key={name}
            />
          ))}
        </div>
      );
  }
}

const ORBITS = [106, 124, 143];

/**
 * A capa: a foto da profissional ou, sem foto, a do tema. A do tema é neutra e
 * recebe a cor da página por cima; a dela sai como ela enviou.
 */
export function AreaCover({
  contain = false,
  cover,
  person = false,
  theme,
}: {
  /** Logo ou arte: aparece inteira, sem corte. */
  contain?: boolean;
  cover: string | null;
  /** Foto de alguém: o rosto fica no alto, e a troca é suave. */
  person?: boolean;
  theme: AreaDesign["theme"];
}) {
  return (
    <div aria-hidden="true" className="area-cover">
      {theme === "nocturne" && (
        <svg className="area-orbits" viewBox="0 0 300 300">
          {ORBITS.map((r, index) => (
            <g
              className="area-orbit"
              key={r}
              style={{ "--orbit": index } as CSSProperties}
            >
              <circle className="area-orbit-line" cx="150" cy="150" r={r} />
              <circle
                className="area-orbit-dot"
                cx={150 + r}
                cy="150"
                r={4.5 - index}
              />
            </g>
          ))}
        </svg>
      )}
      <div className={
          !cover
            ? "area-window is-toned"
            : contain
              ? "area-window is-whole"
              : person
                ? "area-window is-person"
                : "area-window"
        }>
        {/* eslint-disable-next-line @next/next/no-img-element -- a capa vem dentro da resposta; a do tema já sai no tamanho certo. */}
        <img
          alt=""
          className="area-photo"
          key={person ? cover : "area-photo"}
          src={cover ?? `/loyalty/page-${theme}.webp`}
        />
      </div>
      {theme === "garden" && (
        <>
          <span className="area-bough is-top" style={maskOf("corner-botanical")} />
          <span className="area-bough is-bottom" style={maskOf("corner-floral")} />
        </>
      )}
    </div>
  );
}

/** Selo giratório, só de enfeite. */
export function AreaBadge({ text }: { text: string }) {
  const ring = `${text} ✦ `.toLocaleUpperCase("pt-BR");
  const repeats = Math.max(1, Math.round(34 / ring.length));
  return (
    <svg aria-hidden="true" className="area-badge" viewBox="0 0 120 120">
      <defs>
        <path
          d="M60 60m-43 0a43 43 0 1 1 86 0a43 43 0 1 1-86 0"
          id="area-badge-path"
        />
      </defs>
      <circle className="area-badge-disc" cx="60" cy="60" r="59" />
      <g className="area-badge-ring">
        <text>
          <textPath
            href="#area-badge-path"
            lengthAdjust="spacing"
            textLength="266"
          >
            {ring.repeat(repeats).trimEnd()}
          </textPath>
        </text>
      </g>
      <path className="area-badge-star" d={sparkle(60, 60, 17)} />
    </svg>
  );
}

/** Faixa que corre, só de enfeite. */
export function AreaRibbon({ text }: { text: string }) {
  return (
    <div aria-hidden="true" className="area-ribbon">
      <div>
        {[0, 1].map((half) => (
          <span key={half}>
            {Array.from({ length: 6 }, (_, index) => (
              <b key={index}>
                {text} <i>✦</i>
              </b>
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}
