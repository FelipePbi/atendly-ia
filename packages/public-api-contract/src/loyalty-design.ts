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
  /** A imagem que ela enviou (D-261). */
  "own",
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
export const CARD_ALIGNS = ["left", "center", "right"] as const;
export const AREA_THEMES = ["atelier", "nocturne", "garden", "vivid"] as const;

export const CARD_TITLE_MAX_LENGTH = 28;
export const CARD_TAGLINE_MAX_LENGTH = 32;

/** Partes do cartão com tamanho próprio, em porcentagem do normal (D-261). */
export const CARD_SIZE_PARTS = [
  "logo",
  "art",
  "title",
  "tagline",
  "stamps",
  "count",
  "reward",
  "mark",
] as const;
export const CARD_SIZE_MIN = 50;
export const CARD_SIZE_MAX = 180;
const sizeSchema = z
  .number()
  .int()
  .min(CARD_SIZE_MIN)
  .max(CARD_SIZE_MAX)
  .default(100);
const NORMAL_SIZES = {
  logo: 100,
  art: 100,
  title: 100,
  tagline: 100,
  stamps: 100,
  count: 100,
  reward: 100,
  mark: 100,
};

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
    // Ajuste fino da logo, em porcentagem do espaço que ela tem (D-275).
    /** 0 encosta no limite de cima; 100 é o mais baixo. */
    logoDown: z.number().int().min(0).max(100).default(0),
    /** Só no centro: 0 é o lado esquerdo, 50 o meio, 100 o direito. */
    logoAcross: z.number().int().min(0).max(100).default(50),
    title: z.string().trim().min(1).max(CARD_TITLE_MAX_LENGTH),
    tagline: z.string().trim().max(CARD_TAGLINE_MAX_LENGTH),
    // O que o cartão escreve (D-261). Quem salvou antes disto via tudo.
    /** Nome do negócio, em marca d'água. */
    showName: z.boolean().default(true),
    /** "4 de 10 selos". */
    showCount: z.boolean().default(true),
    showReward: z.boolean().default(true),
    /** Lado da ilustração ou imagem do topo. */
    artAlign: z.enum(CARD_ALIGNS).default("center"),
    /** Pinta a imagem dela com o metal do cartão. */
    artTint: z.boolean().default(false),
    /** Lado do título, da frase, do contador e do prêmio. */
    textAlign: z.enum(CARD_ALIGNS).default("center"),
    sizes: z
      .object({
        logo: sizeSchema,
        art: sizeSchema,
        title: sizeSchema,
        tagline: sizeSchema,
        stamps: sizeSchema,
        count: sizeSchema,
        reward: sizeSchema,
        mark: sizeSchema,
      })
      .strict()
      .default(NORMAL_SIZES),
  })
  .strict();

export const areaDesignSchema = z
  .object({ theme: z.enum(AREA_THEMES), color: colorSchema })
  .strict();

/** De onde sai a imagem do convite (D-262). */
export const INVITE_PICTURES = ["theme", "cover", "logo", "art", "own"] as const;
const DEFAULT_INVITE = { picture: "theme", showName: true } as const;
export const inviteDesignSchema = z
  .object({
    picture: z.enum(INVITE_PICTURES),
    /** Nome do negócio no topo do convite e na prévia do link. */
    showName: z.boolean(),
  })
  .strict();

export const loyaltyAppearanceInputSchema = z
  .object({
    card: cardDesignSchema,
    page: areaDesignSchema,
    invite: inviteDesignSchema.default(DEFAULT_INVITE),
    /** Foto da abertura da página: a do negócio ou a da cliente (D-263). */
    heroPhoto: z.enum(["business", "customer"]).default("business"),
    /** Cada cliente pode trocar modelo e cor da página dela (D-270). */
    customerLook: z.boolean().default(true),
  })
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
      logoDown: 0,
      logoAcross: 50,
      title: "Cartão fidelidade",
      tagline: "",
      showName: true,
      showCount: true,
      showReward: true,
      artAlign: "center",
      artTint: false,
      textAlign: "center",
      sizes: NORMAL_SIZES,
    },
    page: { theme: "atelier", color: "#1c5a50" },
    invite: DEFAULT_INVITE,
    heroPhoto: "business",
    customerLook: true,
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

// Imagem dela no cartão, em PNG para guardar o fundo transparente (D-261).
export const CARD_ART_MAX_BYTES = 300 * 1024;
export const CARD_ART_MAX_SIDE = 640;
export const cardArtImageSchema = z
  .string()
  .max(22 + Math.ceil(CARD_ART_MAX_BYTES / 3) * 4)
  .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/);
export const cardArtInputSchema = z
  .object({ art: cardArtImageSchema })
  .strict();
export const cardArtSchema = z.object({ art: cardArtImageSchema.nullable() });

export const loyaltyAppearanceSchema = z.object({
  card: cardDesignSchema,
  page: areaDesignSchema,
  cover: areaCoverImageSchema.nullable(),
  art: cardArtImageSchema.nullable(),
  invite: inviteDesignSchema,
  heroPhoto: z.enum(["business", "customer"]),
  customerLook: z.boolean().default(true),
  invitePhoto: areaCoverImageSchema.nullable(),
});
export const invitePhotoInputSchema = z
  .object({ invitePhoto: areaCoverImageSchema })
  .strict();
export const invitePhotoSchema = z.object({
  invitePhoto: areaCoverImageSchema.nullable(),
});

export type InviteDesign = z.output<typeof inviteDesignSchema>;
export type InvitePhoto = z.output<typeof invitePhotoSchema>;
export type CardDesign = z.output<typeof cardDesignSchema>;
export type AreaDesign = z.output<typeof areaDesignSchema>;
export type LoyaltyAppearance = z.output<typeof loyaltyAppearanceSchema>;
export type AreaCover = z.output<typeof areaCoverSchema>;
export type CardArt = z.output<typeof cardArtSchema>;
export type LoyaltyAppearanceInput = z.output<
  typeof loyaltyAppearanceInputSchema
>;
