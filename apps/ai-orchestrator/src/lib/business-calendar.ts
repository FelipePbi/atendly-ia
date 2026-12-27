import { addDays } from "./dates.js";

/**
 * Dia da semana e data, calculados aqui e nunca pelo modelo. Na bateria de
 * conversas de 2026-12-25 a IA ofereceu "quinta (15/01)" quando 15/01 era
 * sexta e gravou o atendimento no dia errado.
 */
const WEEKDAYS = [
  "domingo",
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
] as const;

const WEEKDAY_PATTERN =
  "(domingo|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado)";

/** `YYYY-MM-DD` no fuso do negócio. */
export function localDateOf(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** Hora cheia (0 a 23) no fuso do negócio. */
export function localHourOf(iso: string, timeZone: string): number {
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date(iso)),
  );
}

export function weekdayIndexOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

export function weekdayOf(date: string): string {
  return WEEKDAYS[weekdayIndexOf(date)];
}

/** `2027-01-14` vira `quinta (14/01)`, o formato que a IA usa com a cliente. */
export function dayLabel(date: string): string {
  const [, month, day] = date.split("-");
  return `${weekdayOf(date)} (${day}/${month})`;
}

/** `09:00` vira `9h`; `13:30` vira `13h30`. */
export function shortTime(time: string): string {
  const [hours, minutes] = time.split(":");
  return `${Number(hours)}h${minutes === "00" ? "" : minutes}`;
}

/** O texto fala deste dia: pela data, pelo nome, ou por hoje e amanhã. */
export function mentionsDate(
  text: string,
  date: string,
  today: string,
): boolean {
  const spoken = fold(text);
  const [, month, day] = date.split("-");
  const shortDate = new RegExp(
    `(?<!\\d)0?${Number(day)}/0?${Number(month)}(?!\\d)|\\bdia 0?${Number(day)}\\b`,
    "u",
  );
  if (shortDate.test(spoken)) return true;
  if (new RegExp(`\\b${fold(weekdayOf(date))}\\b`, "u").test(spoken))
    return true;
  if (date === today) return /\bhoje\b/u.test(spoken);
  if (date === addDays(today, 1)) return /\bamanha\b/u.test(spoken);
  if (date === addDays(today, 2)) return /\bdepois de amanha\b/u.test(spoken);
  return false;
}

/**
 * "Amanhã, quinta (14/01)" dito na própria quinta vira "hoje, quinta (14/01)";
 * se o dia não é hoje nem amanhã, a palavra sai e fica a data.
 */
export function alignRelativeDays(text: string, today: string): string {
  return text.replace(
    /(?<!\p{L})(hoje|amanh[ãa])(,?\s+(?:\p{L}+(?:-feira)?\s*)?\(?(?<!\d)(\d{1,2})\/(\d{1,2})\)?)/giu,
    (match: string, word: string, rest: string, day: string, month: string) => {
      const date = resolveDate(Number(day), Number(month), today, []);
      if (!date) return match;
      const right =
        date === today ? "hoje" : date === addDays(today, 1) ? "amanhã" : "";
      if (right && fold(right) === fold(word)) return match;
      const upper = word[0] === word[0].toUpperCase();
      const text = right ? `${right}${rest}` : rest.replace(/^,?\s+/u, "");
      return upper ? text[0].toUpperCase() + text.slice(1) : text;
    },
  );
}

/**
 * Dias que a resposta cita errado em relação a hoje: data que já passou, ou
 * "amanhã, quarta (13/01)" repetido dois dias depois. A IA copiou a própria
 * oferta antiga quando a cliente voltou a escrever (bateria de 2026-12-25).
 */
export function outdatedDays(text: string, today: string): string[] {
  const found: string[] = [];
  const spokenDate =
    /(?:(hoje|amanh[ãa]),?\s+(?:\p{L}+(?:-feira)?\s*)?)?\(?(?<!\d)(\d{1,2})\/(\d{1,2})(?![\d/])/giu;
  for (const match of text.matchAll(spokenDate)) {
    const date = resolveDate(Number(match[2]), Number(match[3]), today, []);
    if (!date) continue;
    const label = `${match[2]}/${match[3]}`;
    if (date < today) {
      found.push(`${label} ja passou`);
      continue;
    }
    const relative = match[1] ? fold(match[1]) : "";
    const expected =
      relative === "hoje" ? today : relative ? addDays(today, 1) : date;
    if (relative && expected !== date) {
      found.push(`${label} nao e ${relative}`);
    }
  }
  return found;
}

/** Próximos dias já com o dia da semana certo, para o prompt. */
export function upcomingDays(today: string, count: number): string {
  return Array.from({ length: count }, (_, index) =>
    dayLabel(addDays(today, index)),
  ).join(", ");
}

/**
 * O ano nunca é dito na conversa: vale o da data que a agenda devolveu
 * (`evidence`, com datas `YYYY-MM-DD`); sem ela, a data mais próxima de hoje.
 */
function resolveDate(
  day: number,
  month: number,
  today: string,
  evidence: readonly string[],
): string | null {
  const monthDay = `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  for (const source of evidence) {
    const seen = new RegExp(`\\b(20\\d{2})-${monthDay}\\b`, "u").exec(source);
    if (seen) return `${seen[1]}-${monthDay}`;
  }
  const year = Number(today.slice(0, 4));
  const base = Date.parse(`${today}T12:00:00Z`);
  let best: { date: string; distance: number } | null = null;
  for (const candidateYear of [year - 1, year, year + 1]) {
    const value = new Date(Date.UTC(candidateYear, month - 1, day, 12));
    if (value.getUTCMonth() !== month - 1 || value.getUTCDate() !== day) {
      continue;
    }
    // Agenda é futuro: uma data passada só ganha se for bem recente.
    const days = (value.getTime() - base) / 86_400_000;
    const distance = days < 0 ? -days * 4 : days;
    if (!best || distance < best.distance) {
      best = { date: value.toISOString().slice(0, 10), distance };
    }
  }
  return best?.date ?? null;
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

// "quinta (14/01)", "quinta-feira, 14/01", "quinta, dia 14/01".
const WEEKDAY_THEN_DATE = new RegExp(
  `\\b${WEEKDAY_PATTERN}(-feira)?([\\s,(]*(?:dia\\s+)?)(\\d{1,2})/(\\d{1,2})\\b`,
  "giu",
);

export interface WeekdayMismatch {
  said: string;
  date: string;
  actual: string;
}

export function weekdayMismatches(
  text: string,
  today: string,
  evidence: readonly string[] = [],
): WeekdayMismatch[] {
  const found: WeekdayMismatch[] = [];
  for (const match of text.matchAll(WEEKDAY_THEN_DATE)) {
    const date = resolveDate(
      Number(match[4]),
      Number(match[5]),
      today,
      evidence,
    );
    if (!date) continue;
    const actual = weekdayOf(date);
    if (fold(actual) !== fold(match[1])) {
      found.push({ said: match[1], date: `${match[4]}/${match[5]}`, actual });
    }
  }
  return found;
}

/**
 * "No sábado tenho às 9h" vira "No sábado (16/01) tenho às 9h" quando a agenda
 * consultada neste turno só tem um sábado. Sem a data, "sexta" pode ser duas.
 */
export function addMissingDates(
  text: string,
  consultedDates: readonly string[],
): string {
  let result = text;
  for (const weekday of WEEKDAYS) {
    const dates = [
      ...new Set(consultedDates.filter((date) => weekdayOf(date) === weekday)),
    ];
    if (dates.length !== 1) continue;
    const [, month, day] = dates[0].split("-");
    if (result.includes(`${day}/${month}`)) continue;
    const spoken =
      weekday === "terça"
        ? "ter[cç]a"
        : weekday === "sábado"
          ? "s[aá]bado"
          : weekday;
    result = result.replace(
      new RegExp(
        `(?<!\\p{L})((?<!vejo )(?<!at[eé] )${spoken}(?:-feira)?)(?!\\p{L}|-feira|[\\s,(]*(?:dia\\s+)?\\d{1,2}/)`,
        "iu",
      ),
      `$1 (${day}/${month})`,
    );
  }
  return result;
}

/**
 * "dia 21 (sexta-feira)", sem o mês: vale o próximo dia 21. O modelo local
 * errava o dia da semana assim (2026-12-27).
 */
function alignDayOfMonth(text: string, today: string): string {
  return text.replace(
    new RegExp(
      `(?<!\\p{L})(dia (\\d{1,2}) \\()${WEEKDAY_PATTERN}(-feira)?(?=\\))`,
      "giu",
    ),
    (match: string, before: string, day: string, said: string) => {
      const [year, month] = today.split("-").map(Number);
      for (let ahead = 0; ahead < 3; ahead += 1) {
        const date = new Date(Date.UTC(year, month - 1 + ahead, Number(day), 12));
        const iso = date.toISOString().slice(0, 10);
        if (date.getUTCDate() !== Number(day) || iso < today) continue;
        const actual = weekdayOf(iso);
        return fold(actual) === fold(said) ? match : `${before}${actual}`;
      }
      return match;
    },
  );
}

/**
 * Última barreira: o nome do dia segue a data, porque é a data que foi
 * consultada e gravada na agenda. Também acerta "na sábado" e "no quinta".
 */
export function alignWeekdaysToDates(
  text: string,
  today: string,
  evidence: readonly string[] = [],
): string {
  const aligned = text.replace(
    WEEKDAY_THEN_DATE,
    (
      match: string,
      said: string,
      feira: string | undefined,
      between: string,
      day: string,
      month: string,
    ) => {
      const date = resolveDate(Number(day), Number(month), today, evidence);
      if (!date) return match;
      const actual = weekdayOf(date);
      if (fold(actual) === fold(said)) return match;
      const name =
        said[0] === said[0].toUpperCase()
          ? actual[0].toUpperCase() + actual.slice(1)
          : actual;
      const keepsFeira = feira && !/^(domingo|sábado)$/u.test(actual);
      return `${name}${keepsFeira ? feira : ""}${between}${day}/${month}`;
    },
  );
  return (
    alignDayOfMonth(aligned, today)
      .replace(
        new RegExp(
          `(?<!\\p{L})${WEEKDAY_PATTERN},\\s+(?=\\1(?!\\p{L}))`,
          "giu",
        ),
        "",
      )
      // "Às sexta (22/01)" vira "Na sexta (22/01)".
      .replace(
        /(?<![\p{L}\d])([AÀaà])s (segunda|ter[cç]a|quarta|quinta|sexta)(?!s|\p{L})/gu,
        (_match, letter: string, day: string) =>
          `${letter === letter.toUpperCase() ? "Na" : "na"} ${day}`,
      )
      .replace(
        /(?<![\p{L}\d])([NnDd])a (s[áa]bado|domingo)\b/gu,
        (_match, letter: string, day: string) => `${letter}o ${day}`,
      )
      .replace(
        /(?<![\p{L}\d])([NnDd])o (segunda|ter[cç]a|quarta|quinta|sexta)\b/gu,
        (_match, letter: string, day: string) => `${letter}a ${day}`,
      )
  );
}
