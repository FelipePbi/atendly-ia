import type { CustomerArea } from "@/data";

/**
 * As fotos da retrospectiva (D-272). As de cílios e sobrancelha só entram para
 * quem fez isso: numa manicure, o olho seria o serviço de outra. As outras
 * clientes veem flores, seda e brilho. Nenhuma é de cliente de verdade.
 */
export type RecapScene =
  | "end"
  | "favorite"
  | "since"
  | "start"
  | "thanks"
  | "visits";

const photo = (name: string) => `/recap/${name}.webp`;
const LOOKS =
  /c[ií]lio|sobrancelh|lash|brow|r[ií]mel|henna|design de olhar|volume (?:russo|brasileiro|egípcio|egipcio)/iu;
const BROWS = /sobrancelh|brow|henna/iu;

export interface RecapArt {
  /** Cílios e sobrancelha: o traço dos cílios também só aparece aqui. */
  eyes: boolean;
  scenes: Record<RecapScene, string>;
  /** O story: abertura, uma foto por número, em rodízio, e o fim. */
  story: { close: string; numbers: string[]; open: string };
}

/** As duas fotos que a cliente pode trocar pela dela (D-274). */
export type OwnSlot = "look" | "me";
export type OwnPhotos = Partial<Record<OwnSlot, string>>;
/** Onde cada uma aparece nas telas. */
export const SLOT_OF: Partial<Record<RecapScene, OwnSlot>> = {
  start: "look",
  thanks: "me",
};

/** Foto dela: leva a cor da página bem mais de leve. */
export const isOwn = (source: string) => source.startsWith("data:");

export function recapArt(
  area: Pick<CustomerArea, "history" | "recap" | "upcoming">,
  own: OwnPhotos = {},
): RecapArt {
  const art = stockArt(area);
  const { look, me } = own;
  return {
    ...art,
    scenes: {
      ...art.scenes,
      start: look ?? art.scenes.start,
      thanks: me ?? art.scenes.thanks,
    },
    story: {
      ...art.story,
      close: me ?? art.story.close,
      open: look ?? art.story.open,
    },
  };
}

function stockArt(
  area: Pick<CustomerArea, "history" | "recap" | "upcoming">,
): RecapArt {
  const favorite = area.recap?.favoriteService ?? "";
  const done = [
    favorite,
    ...[...area.history, ...area.upcoming].flatMap((visit) => visit.services),
  ].join(" ");
  if (!LOOKS.test(done)) return PLAIN_ART;
  return {
    eyes: true,
    scenes: {
      start: photo("lashes"),
      visits: photo("tools"),
      favorite: photo(BROWS.test(favorite) ? "brow" : "lashes"),
      since: photo("flowers"),
      thanks: photo("portrait"),
      end: photo("glow"),
    },
    story: {
      open: photo("lashes"),
      numbers: [photo("brow"), photo("tools"), photo("flowers")],
      close: photo("portrait"),
    },
  };
}

export const PLAIN_ART: RecapArt = {
  eyes: false,
  scenes: {
    start: photo("silk"),
    visits: photo("flowers"),
    favorite: photo("silk"),
    since: photo("flowers"),
    thanks: photo("silk"),
    end: photo("glow"),
  },
  story: {
    open: photo("silk"),
    numbers: [photo("flowers"), photo("glow"), photo("silk")],
    close: photo("flowers"),
  },
};
