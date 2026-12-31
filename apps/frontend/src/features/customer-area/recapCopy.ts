import type { CustomerArea } from "@/data";

type Recap = NonNullable<CustomerArea["recap"]>;

/** Textos da retrospectiva (D-267): na página e na imagem para postar. */

export const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

/** "março de 2025". */
export function sinceLabel(since: string): string {
  const [year, month] = since.split("-");
  return `${MONTHS[Number(month) - 1]} de ${year}`;
}

/** Quem veio pouco não pode se sentir cobrada: nenhuma frase mede quantidade. */
export function visitsPhrase(visits: number): string {
  return visits > 5
    ? "Você se colocou na própria agenda. Isso é amor-próprio."
    : "Cada pausa dessas foi um presente seu para você.";
}

export function firstBookingMessage(businessName: string, year: number): string {
  return `${businessName ? `Oi, ${businessName}!` : "Oi!"} Quero marcar meu primeiro horário de ${year}.`;
}

export type StoryPart = "favorite" | "month" | "offer" | "since" | "visits";
export type StoryChoice = Record<StoryPart, boolean>;

/**
 * O que ela pode pôr na imagem. O serviço preferido vem desmarcado: ela decide
 * se quer contar o que faz.
 */
export function storyOptions(
  recap: Recap,
  friendOffer: string | null,
): Array<{ label: string; on: boolean; part: StoryPart }> {
  return [
    { label: "Quantas vezes você veio", on: true, part: "visits" },
    ...(recap.topMonth
      ? [{ label: "Seu mês", on: true, part: "month" as const }]
      : []),
    ...(recap.favoriteService
      ? [{ label: "Seu serviço preferido", on: false, part: "favorite" as const }]
      : []),
    { label: "Desde quando é cliente", on: true, part: "since" },
    ...(friendOffer
      ? [{ label: "Presente para as amigas", on: true, part: "offer" as const }]
      : []),
  ];
}

export interface StoryContent {
  brand: string;
  /** Frase curta, na abertura e quando não há números. */
  phrase: string;
  /** Caixa do fim da imagem. */
  footer: { label: string; value: string } | null;
  rows: Array<{ label: string; value: string }>;
  title: [string, string];
}

/** Só o que vai na imagem pública: nada de nome dela, link pessoal ou valor. */
export function storyContent(
  recap: Recap,
  businessName: string,
  friendOffer: string | null,
  shown: ReadonlySet<StoryPart>,
): StoryContent {
  const row = (part: StoryPart, label: string, value: string | null) =>
    shown.has(part) && value ? [{ label, value }] : [];
  return {
    brand: businessName,
    title: ["Meu", String(recap.year)],
    phrase: "Um ano inteiro cuidando de mim.",
    rows: [
      ...row("visits", "Eu vim", `${recap.visits} vezes`),
      ...row("month", "Meu mês", recap.topMonth ? MONTHS[recap.topMonth - 1] : null),
      ...row("favorite", "Meu preferido", recap.favoriteService),
      ...row("since", "Cliente desde", sinceLabel(recap.since)),
    ],
    footer:
      friendOffer && shown.has("offer")
        ? { label: "Presente para minhas amigas", value: friendOffer }
        : null,
  };
}

/** Imagem que a profissional posta para as clientes pedirem a delas. */
export function announcementStory(
  year: number,
  businessName: string,
): StoryContent {
  return {
    brand: businessName,
    title: ["Seu", String(year)],
    phrase: "Vem ver como foi o seu ano com a gente.",
    rows: [
      { label: "Sua retrospectiva", value: "está pronta" },
      { label: "Quantas vezes você veio,", value: "seu mês e mais" },
    ],
    footer: { label: "Me manda no WhatsApp", value: "RETROSPECTIVA" },
  };
}

export function recapAnnouncement(year: number): string {
  return `Sua retrospectiva de ${year} está pronta! ✨ Quantas vezes você veio, qual foi o seu mês e desde quando a gente se conhece. Me manda RETROSPECTIVA no WhatsApp que você recebe a sua 💛 Só até 10/01.`;
}
