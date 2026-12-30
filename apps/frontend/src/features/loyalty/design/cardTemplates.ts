import type { CardDesign } from "@/data";

/**
 * Os modelos prontos (D-254): pontos de partida, e não caixas fechadas. Depois
 * de escolher, cada parte troca sozinha.
 */
export type CardLook = Pick<
  CardDesign,
  | "backdrop"
  | "base"
  | "emblem"
  | "foil"
  | "frame"
  | "lettering"
  | "stampEmpty"
  | "stampMark"
  | "stampShape"
  | "tint"
>;

export interface CardTemplate {
  look: CardLook;
  name: string;
}

const look = (
  base: string,
  tint: string,
  foil: CardDesign["foil"],
  backdrop: CardDesign["backdrop"],
  frame: CardDesign["frame"],
  emblem: CardDesign["emblem"],
  stampShape: CardDesign["stampShape"],
  stampMark: CardDesign["stampMark"],
  stampEmpty: CardDesign["stampEmpty"],
  lettering: CardDesign["lettering"],
): CardLook => ({
  backdrop,
  base,
  emblem,
  foil,
  frame,
  lettering,
  stampEmpty,
  stampMark,
  stampShape,
  tint,
});

export const CARD_TEMPLATES: readonly CardTemplate[] = [
  { name: "Ouro negro", look: look("#15110d", "#7a5a26", "gold", "silk", "filigree", "lashes", "circle", "lash", "blank", "capitals") },
  { name: "Jardim rosé", look: look("#f6dedb", "#e6a7a6", "rose", "petals", "botanical", "bloom", "flower", "flower", "mark", "script") },
  { name: "Maré", look: look("#e6f3ef", "#5fae9f", "gold", "ink", "none", "eye", "pearl", "drop", "mark", "refined") },
  { name: "Meia-noite", look: look("#0d1836", "#3c5cb4", "rose", "night", "line", "moon", "circle", "star", "number", "refined") },
  { name: "Terracota", look: look("#9c4227", "#dd8d4a", "gold", "rays", "arch", "lotus", "arch", "sparkle", "number", "capitals") },
  { name: "Lilás", look: look("#eee4f7", "#b592d8", "gold", "marble", "none", "polish", "heart", "heart", "number", "script") },
  { name: "Esmeralda", look: look("#0c3a31", "#1e7e67", "gold", "deco", "deco", "scissors", "hexagon", "scissors", "mark", "capitals") },
  { name: "Marfim", look: look("#f8f1e2", "#d9bd85", "gold", "silk", "lace", "hair", "circle", "leaf", "blank", "refined") },
  { name: "Vinho", look: look("#4a0d20", "#99304f", "gold", "waves", "line", "crown", "scallop", "crown", "blank", "capitals") },
  { name: "Nude lapidado", look: look("#efd9cd", "#cd9581", "copper", "facets", "none", "brow", "diamond", "sparkle", "number", "modern") },
  { name: "Ametista", look: look("#2b1140", "#8443b4", "rose", "aurora", "pearls", "butterfly", "flower", "butterfly", "mark", "classic") },
  { name: "Eucalipto", look: look("#f4f1e6", "#8fb39c", "tone", "shade", "botanical", "sprig", "circle", "leaf", "mark", "classic") },
  { name: "Granilite", look: look("#fbe9df", "#ee8d72", "tone", "terrazzo", "scallop", "hand", "bottle", "polish", "number", "modern") },
  { name: "Boreal", look: look("#101a3a", "#27b8a6", "silver", "aurora", "none", "mirror", "pearl", "sparkle", "blank", "modern") },
  { name: "Buquê", look: look("#5b1f3b", "#d77a98", "rose", "petals", "floral", "lipstick", "scallop", "heart", "number", "script") },
  { name: "Galeria", look: look("#fbfaf6", "#d9d2c3", "tone", "plain", "line", "none", "circle", "check", "number", "modern") },
];

/** Pares prontos de cor e efeito, que combinam entre si. */
export const CARD_PALETTES: ReadonlyArray<{
  base: string;
  name: string;
  tint: string;
}> = [
  { base: "#15110d", name: "Preto", tint: "#7a5a26" },
  { base: "#0d1836", name: "Azul-noite", tint: "#3c5cb4" },
  { base: "#0c3a31", name: "Esmeralda", tint: "#1e7e67" },
  { base: "#4a0d20", name: "Vinho", tint: "#99304f" },
  { base: "#2b1140", name: "Ametista", tint: "#8443b4" },
  { base: "#9c4227", name: "Terracota", tint: "#dd8d4a" },
  { base: "#6a6f3a", name: "Oliva", tint: "#a9ae62" },
  { base: "#b0405f", name: "Rosa vivo", tint: "#ee8fa6" },
  { base: "#f6dedb", name: "Rosé", tint: "#e6a7a6" },
  { base: "#eee4f7", name: "Lilás", tint: "#b592d8" },
  { base: "#dcefe9", name: "Menta", tint: "#5fae9f" },
  { base: "#dfe9f5", name: "Azul-claro", tint: "#7fa6d6" },
  { base: "#fbe9df", name: "Pêssego", tint: "#ee8d72" },
  { base: "#f8f1e2", name: "Marfim", tint: "#e2c792" },
];

/** O modelo que a profissional está usando sem mudar nada, se houver. */
export function matchingTemplate(design: CardDesign): string | null {
  return (
    CARD_TEMPLATES.find((template) =>
      Object.entries(template.look).every(
        ([key, value]) => design[key as keyof CardLook] === value,
      ),
    )?.name ?? null
  );
}

const pick = <T>(items: readonly T[], random: () => number): T =>
  items[Math.floor(random() * items.length)];

/** Mistura modelos: o conjunto de cores de um com os desenhos de outros. */
export function surpriseLook(random: () => number = Math.random): CardLook {
  const colors = pick(CARD_TEMPLATES, random).look;
  const art = pick(CARD_TEMPLATES, random).look;
  const stamps = pick(CARD_TEMPLATES, random).look;
  return {
    ...art,
    base: colors.base,
    foil: colors.foil,
    stampEmpty: stamps.stampEmpty,
    stampMark: stamps.stampMark,
    stampShape: stamps.stampShape,
    tint: colors.tint,
  };
}
