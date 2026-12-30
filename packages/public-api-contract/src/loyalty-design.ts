import { z } from "zod";

// --- Visual do cartão e da página da cliente (D-254) ---------------------------
// Só escolhas: o desenho de cada uma mora no frontend. Nome novo entra no fim da
// lista; tirar um nome faz o BFF voltar ao visual padrão de quem o usava.

export const CARD_FOILS = ["gold", "rose", "silver", "copper", "tone"] as const;
export const CARD_BACKDROPS = [
  "plain",
  "silk",
  "ink",
  "marble",
  "terrazzo",
  "facets",
  "night",
  "waves",
  "deco",
  "aurora",
  "petals",
  "rays",
  "shade",
] as const;
export const CARD_FRAMES = [
  "none",
  "line",
  "filigree",
  "deco",
  "botanical",
  "floral",
  "arch",
  "pearls",
  "scallop",
  "lace",
] as const;
export const CARD_EMBLEMS = [
  "none",
  "lashes",
  "eye",
  "brow",
  "polish",
  "hand",
  "scissors",
  "hair",
  "brush",
  "lipstick",
  "lotus",
  "bloom",
  "butterfly",
  "moon",
  "crown",
  "sprig",
  "mirror",
] as const;
export const STAMP_SHAPES = [
  "circle",
  "scallop",
  "flower",
  "heart",
  "diamond",
  "hexagon",
  "arch",
  "bottle",
  "pearl",
] as const;
export const STAMP_MARKS = [
  "check",
  "heart",
  "star",
  "sparkle",
  "flower",
  "leaf",
  "butterfly",
  "scissors",
  "lash",
  "polish",
  "drop",
  "crown",
  "monogram",
] as const;
export const STAMP_EMPTIES = ["number", "mark", "blank"] as const;
export const CARD_LETTERINGS = [
  "classic",
  "capitals",
  "modern",
  "refined",
  "script",
] as const;
export const LOGO_PLACES = ["center", "left", "right", "hidden"] as const;
export const AREA_THEMES = ["atelier", "nocturne", "garden", "vivid"] as const;

export const CARD_TITLE_MAX_LENGTH = 28;
export const CARD_TAGLINE_MAX_LENGTH = 32;

const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);

export const cardDesignSchema = z
  .object({
    /** Cor do cartão. */
    base: colorSchema,
    /** Cor do efeito do fundo. */
    tint: colorSchema,
    /** Metal das linhas e dos selos. */
    foil: z.enum(CARD_FOILS),
    backdrop: z.enum(CARD_BACKDROPS),
    frame: z.enum(CARD_FRAMES),
    emblem: z.enum(CARD_EMBLEMS),
    stampShape: z.enum(STAMP_SHAPES),
    stampMark: z.enum(STAMP_MARKS),
    /** O que aparece no selo que falta. */
    stampEmpty: z.enum(STAMP_EMPTIES),
    lettering: z.enum(CARD_LETTERINGS),
    logoPlace: z.enum(LOGO_PLACES),
    title: z.string().trim().min(1).max(CARD_TITLE_MAX_LENGTH),
    tagline: z.string().trim().max(CARD_TAGLINE_MAX_LENGTH),
  })
  .strict();

export const areaDesignSchema = z
  .object({ theme: z.enum(AREA_THEMES), color: colorSchema })
  .strict();

export const loyaltyAppearanceInputSchema = z
  .object({ card: cardDesignSchema, page: areaDesignSchema })
  .strict();

/** Quem nunca escolheu. */
export const DEFAULT_APPEARANCE: z.output<typeof loyaltyAppearanceInputSchema> =
  {
    card: {
      base: "#123f38",
      tint: "#2c7a68",
      foil: "gold",
      backdrop: "silk",
      frame: "line",
      emblem: "bloom",
      stampShape: "circle",
      stampMark: "sparkle",
      stampEmpty: "number",
      lettering: "classic",
      logoPlace: "center",
      title: "Cartão fidelidade",
      tagline: "",
    },
    page: { theme: "atelier", color: "#1c5a50" },
  };

// Foto de capa da página, no mesmo formato da logo.
export const AREA_COVER_MAX_BYTES = 220 * 1024;
export const AREA_COVER_MAX_SIDE = 1_280;
export const areaCoverImageSchema = z
  .string()
  .max(23 + Math.ceil(AREA_COVER_MAX_BYTES / 3) * 4)
  .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/);
export const areaCoverInputSchema = z
  .object({ cover: areaCoverImageSchema })
  .strict();
export const areaCoverSchema = z.object({
  cover: areaCoverImageSchema.nullable(),
});

export const loyaltyAppearanceSchema = z.object({
  card: cardDesignSchema,
  page: areaDesignSchema,
  cover: areaCoverImageSchema.nullable(),
});

export type CardDesign = z.output<typeof cardDesignSchema>;
export type AreaDesign = z.output<typeof areaDesignSchema>;
export type LoyaltyAppearance = z.output<typeof loyaltyAppearanceSchema>;
export type AreaCover = z.output<typeof areaCoverSchema>;
export type LoyaltyAppearanceInput = z.output<
  typeof loyaltyAppearanceInputSchema
>;
