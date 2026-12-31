import type { CSSProperties } from "react";

import type { CardDesign } from "@/data";

import { fitLines, widthOf } from "./fitLines";

/**
 * Onde cabe cada parte do cartão (D-261). A profissional escolhe tamanho e
 * lado; daqui sai a medida que respeita isso sem encostar na moldura nem cortar
 * texto. Tudo em `cqw`, centésimos da largura do cartão.
 */
type Align = CardDesign["textAlign"];
type Frame = CardDesign["frame"];

/** Quanto a moldura ocupa de cada ponta, em cima e embaixo. */
const INSETS: Record<Frame, { bl: number; br: number; tl: number; tr: number }> = {
  arch: { bl: 11, br: 11, tl: 26, tr: 26 },
  botanical: { bl: 26, br: 8, tl: 8, tr: 28 },
  deco: { bl: 27, br: 27, tl: 27, tr: 27 },
  filigree: { bl: 27, br: 27, tl: 27, tr: 27 },
  floral: { bl: 8, br: 26, tl: 28, tr: 8 },
  lace: { bl: 27, br: 27, tl: 27, tr: 27 },
  line: { bl: 9, br: 9, tl: 9, tr: 9 },
  none: { bl: 7, br: 7, tl: 7, tr: 7 },
  pearls: { bl: 9, br: 9, tl: 9, tr: 9 },
  scallop: { bl: 9, br: 9, tl: 9, tr: 9 },
};
/** Gravura nos quatro cantos aperta também o meio. */
const CORNERED: ReadonlySet<Frame> = new Set(["deco", "filigree", "lace"]);
const BRANCHED: ReadonlySet<Frame> = new Set(["botanical", "floral"]);

/** Margens de uma faixa: centralizada, ela é simétrica. */
function band(
  align: Align,
  left: number,
  right: number,
): { left: number; right: number; width: number } {
  const [from, to] =
    align === "center"
      ? [Math.max(left, right), Math.max(left, right)]
      : [left, right];
  return { left: from, right: to, width: 100 - from - to };
}

/** Tamanho normal de cada letra, em `cqw`. */
const TITLE: Record<CardDesign["lettering"], number> = {
  capitals: 5.7,
  classic: 6.6,
  modern: 5.8,
  refined: 8.2,
  script: 10.6,
};
const REWARD: Record<CardDesign["lettering"], number> = {
  capitals: 4.1,
  classic: 5,
  modern: 4.7,
  refined: 6,
  script: 7.4,
};
const ART_HEIGHT = 13.6;

/** Do topo do cartão até onde a moldura acaba, já com respiro (D-275). */
const TOP: Record<Frame, number> = {
  arch: 7.2,
  botanical: 5.6,
  deco: 5.8,
  filigree: 5.8,
  floral: 5.6,
  lace: 5.6,
  line: 7,
  none: 5.2,
  pearls: 6.6,
  scallop: 7,
};
/** O que o corpo do cartão já deixa em cima, na folha de estilo. */
const BODY_TOP = 4.4;
/** Tamanho normal da logo. No canto, ela divide a linha com o título. */
const LOGO = {
  center: { height: 11.5, width: 34 },
  side: { height: 11, width: 17 },
};
/** O maior passeio para baixo. */
const LOGO_WAY = 6;

const uppers = (text: string) =>
  (text.match(/\p{Lu}/gu)?.length ?? 0) / Math.max(1, text.replace(/\s/gu, "").length);

/** Medido em cada letra, com folga: nas duas finas, a maiúscula pesa mais. */
const MEASURE: Record<CardDesign["lettering"], (text: string) => number> = {
  capitals: (text) =>
    widthOf(text.toLocaleUpperCase("pt-BR")) + text.length * 0.1,
  classic: (text) => widthOf(text) * 1.02,
  modern: (text) => widthOf(text) * 0.94,
  refined: (text) => widthOf(text) * (0.85 + 0.06 * uppers(text)),
  script: (text) => widthOf(text) * (0.79 + 0.19 * uppers(text)) + 0.3,
};

const cqw = (value: number) => `${value.toFixed(2)}cqw`;

export interface CardLayout {
  mark: string[];
  reward: string[];
  style: CSSProperties;
  title: string[];
}

export function cardLayout(
  design: CardDesign,
  input: {
    businessName: string;
    hasArt: boolean;
    rewardName: string;
    /** Onde a logo está; no canto, o título não passa por baixo dela. */
    logo: "center" | "none" | "side";
  },
): CardLayout {
  const { artAlign, frame, lettering, sizes, textAlign } = design;
  const measure = MEASURE[lettering];
  const scale = (part: keyof CardDesign["sizes"]) => sizes[part] / 100;
  const inset = INSETS[frame];
  const art = band(artAlign, inset.tl, inset.tr);
  // Com pouca coisa em cima, o título sobe até a altura dos cantos.
  const above =
    input.logo === "center"
      ? Math.min(LOGO.center.height * scale("logo"), 18)
      : ART_HEIGHT * scale("art");
  const high = !input.hasArt || above < 11;
  const top = TOP[frame];
  const down = (design.logoDown / 100) * LOGO_WAY;
  const side = {
    // No canto, a logo grande demais tomaria o título ou desceria nos selos.
    height: Math.min(LOGO.side.height * scale("logo"), 17 - down),
    width: Math.min(LOGO.side.width * scale("logo"), 24),
  };
  const middle = input.logo === "side"
    ? top + side.width + 1.8
    : CORNERED.has(frame) || BRANCHED.has(frame)
      ? 14
      : 10;
  const head = high
    ? band(textAlign, inset.tl, inset.tr)
    : band(textAlign, middle, middle);
  const foot = band(textAlign, inset.bl, inset.br);

  const titleSize = TITLE[lettering] * scale("title");
  const title = fitLines(design.title, {
    comfort: head.width / (titleSize * 0.72),
    measure,
    most: 2,
  });
  const rewardSize = REWARD[lettering] * scale("reward");
  const reward = fitLines(input.rewardName, {
    // Encolhe um pouco antes de quebrar, mas nunca abaixo do que se lê.
    comfort:
      foot.width / Math.max(rewardSize * 0.62, Math.min(rewardSize, 3.6)),
    measure,
    most: 3,
  });
  const mark = fitLines(input.businessName, { comfort: 11, measure, most: 2 });
  const markSize = Math.min(
    Math.min(13, 76 / mark.width) * scale("mark"),
    96 / mark.width,
  );
  return {
    mark: mark.lines,
    reward: reward.lines,
    style: {
      "--art-left": cqw(art.left),
      "--art-right": cqw(art.right),
      "--art-size": scale("art"),
      // "10 de 30 selos" e os dois traços também precisam caber.
      "--count-size": cqw(
        Math.min(2.7 * scale("count"), (foot.width - 12) / 9.6),
      ),
      "--foot-left": cqw(foot.left),
      "--foot-right": cqw(foot.right),
      "--head-left": cqw(head.left),
      "--head-right": cqw(head.right),
      "--art-top": cqw(top - BODY_TOP),
      "--logo-across": `${design.logoAcross}%`,
      "--logo-down": cqw(down),
      "--logo-height": cqw(
        input.logo === "side"
          ? side.height
          : Math.min(LOGO.center.height * scale("logo"), 18),
      ),
      "--logo-top": cqw(top),
      "--logo-width": cqw(
        input.logo === "side" ? side.width : Math.min(LOGO.center.width * scale("logo"), art.width),
      ),
      "--mark-size": cqw(markSize),
      "--reward-size": cqw(Math.min(rewardSize, foot.width / reward.width)),
      "--stamp-size": scale("stamps"),
      "--stamps-room": cqw(CORNERED.has(frame) ? 76 : 86),
      "--tagline-size": scale("tagline"),
      "--title-size": cqw(Math.min(titleSize, head.width / title.width)),
    } as CSSProperties,
    title: title.lines,
  };
}
