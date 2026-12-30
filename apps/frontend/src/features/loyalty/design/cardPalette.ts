import type { CSSProperties } from "react";

import type { CardDesign } from "@/data";
import { readableInk } from "@/features/agenda/weekBarLabel";
import {
  contrastRatio,
  darkenUntil,
  hexToRgb,
  hsvToRgb,
  lightenUntil,
  rgbToHex,
  rgbToHsv,
} from "@/shared/serviceColor";

/**
 * As cores do cartão (D-254). A profissional escolhe duas e um metal; o resto
 * sai daqui, com o contraste garantido para qualquer escolha.
 *
 * Arquivo `.ts` de propósito: estas cores são da marca dela, e não do tema do
 * app, então não mudam no claro e no escuro.
 */
type Foil = CardDesign["foil"];

/** Do escuro ao claro e de volta, como a luz corre num metal. */
const METALS: Record<
  Exclude<Foil, "tone">,
  { onDark: readonly string[]; onLight: readonly string[] }
> = {
  copper: {
    onDark: ["#8f4a28", "#f3b48e", "#c06f42", "#ffd9bf", "#a2572f"],
    onLight: ["#6f3517", "#b5683c", "#844321", "#cd8558", "#622c12"],
  },
  gold: {
    onDark: ["#94702c", "#f3dc98", "#c79d4b", "#fff2c6", "#ab8237"],
    onLight: ["#6f5218", "#b48a35", "#83621f", "#cfa552", "#614612"],
  },
  rose: {
    onDark: ["#a56a5e", "#f9cfc3", "#d79a8b", "#ffe9e2", "#b97b6d"],
    onLight: ["#7f453b", "#bd7c6d", "#93554a", "#d3988a", "#713a31"],
  },
  silver: {
    onDark: ["#7f8a96", "#e6ebf0", "#aab4bf", "#ffffff", "#909ba7"],
    onLight: ["#4a535d", "#8a95a1", "#5c6670", "#a7b1bb", "#3f4750"],
  },
};


export function mix(from: string, to: string, amount: number): string {
  const [a, b] = [hexToRgb(from), hexToRgb(to)];
  const part = (key: "b" | "g" | "r") => a[key] + (b[key] - a[key]) * amount;
  return rgbToHex({ b: part("b"), g: part("g"), r: part("r") });
}

/**
 * Claro é o cartão em que texto branco não se lê: ali tinta e metal escurecem
 * juntos. Decidir cada um por si misturava letra clara e escura no mesmo título.
 */
export function isLightCard(base: string): boolean {
  return contrastRatio(mix("#ffffff", base, 0.06), base) < 4.5;
}

/** Clareia no cartão escuro e escurece no claro, até ler. */
export function legibleOn(color: string, base: string, ratio: number): string {
  if (contrastRatio(color, base) >= ratio) return color;
  return isLightCard(base)
    ? darkenUntil(color, base, ratio)
    : lightenUntil(color, base, ratio);
}

/** Tinta do tom do cartão, e não preto ou branco puros. */
export function cardInkOn(base: string): string {
  const { h, s } = rgbToHsv(hexToRgb(base));
  const toned = isLightCard(base)
    ? rgbToHex(hsvToRgb({ h, s: Math.min(0.55, s + 0.3), v: 0.24 }))
    : mix("#ffffff", base, 0.06);
  return contrastRatio(toned, base) >= 4.5 ? toned : readableInk([base]);
}

export interface CardColors {
  base: string;
  deep: string;
  foil: readonly string[];
  glow: string;
  /** Luz e sombra da textura: numa carta clara, a sombra é que leva o tom. */
  high: string;
  ink: string;
  line: string;
  low: string;
  /** Letra pequena, no tom do metal. */
  note: string;
  /** O metal nas letras: cada faixa lê sobre o cartão. */
  text: readonly string[];
  tint: string;
}

export function cardColors(
  design: Pick<CardDesign, "base" | "foil" | "tint"> &
    Partial<Pick<CardDesign, "lettering">>,
): CardColors {
  const { base, tint } = design;
  const light = isLightCard(base);
  const ink = cardInkOn(base);
  const foil =
    design.foil === "tone"
      ? [
          mix(ink, tint, 0.55),
          mix(ink, tint, 0.2),
          mix(ink, tint, 0.45),
          ink,
          mix(ink, tint, 0.55),
        ]
      : METALS[design.foil][light ? "onLight" : "onDark"];
  return {
    base,
    deep: mix(base, "#000000", light ? 0.1 : 0.42),
    foil,
    glow: mix(base, "#ffffff", light ? 0.6 : 0.16),
    high: light ? mix(base, "#ffffff", 0.85) : tint,
    ink,
    line: legibleOn(foil[light ? 0 : 1], base, 3),
    low: light ? tint : mix(base, "#000000", 0.62),
    note: legibleOn(foil[light ? 0 : 1], base, 4.8),
    // O traço da cursiva é fino como o de um texto pequeno.
    text: foil.map((stop) =>
      legibleOn(stop, base, design.lettering === "script" ? 4.6 : 3.2),
    ),
    tint,
  };
}

/** Variáveis que os desenhos leem; `foilId` é o degradê do próprio cartão. */
export function cardStyle(colors: CardColors, foilId: string): CSSProperties {
  return {
    "--card-base": colors.base,
    "--card-deep": colors.deep,
    "--card-foil": `url(#${foilId})`,
    "--card-glow": colors.glow,
    "--card-high": colors.high,
    "--card-ink": colors.ink,
    "--card-line": colors.line,
    "--card-low": colors.low,
    "--card-note": colors.note,
    "--card-metal": `repeating-linear-gradient(118deg, ${[...colors.foil, ...colors.foil.slice(0, -1).reverse()].map((stop, index) => `${stop} calc(var(--metal-step, 3.4cqw) * ${index})`).join(", ")})`,
    "--card-shine": colors.foil[3],
    "--card-text": `linear-gradient(100deg, ${colors.text.join(", ")})`,
    "--card-tint": colors.tint,
  } as CSSProperties;
}
