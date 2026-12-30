/**
 * Texto que precisa caber sem cortar nem encostar em nada: estima a largura,
 * em `em`, e quebra em linhas equilibradas. Quem desenha divide o espaço por
 * `width` e tem o tamanho da letra. A estimativa sobra um pouco de propósito.
 */
const NARROW = /[ijlrtfI.,'’\-|!:;()]/u;
const WIDE = /[\p{Lu}&@%\d]/u;

export function widthOf(text: string): number {
  let width = 0;
  for (const letter of text) {
    if (letter === " ") width += 0.26;
    else if (letter === "M" || letter === "W") width += 0.98;
    else if (letter === "m" || letter === "w") width += 0.9;
    else if (NARROW.test(letter)) width += 0.42;
    else if (WIDE.test(letter)) width += 0.76;
    else if (/\p{Ll}/u.test(letter)) width += 0.58;
    // Emoji e outros alfabetos.
    else width += 1.3;
  }
  return width;
}

type Measure = (text: string) => number;

function split(words: string[], count: number, measure: Measure): string[] {
  if (count === 1 || words.length === 1) return [words.join(" ")];
  let best: string[] = [];
  let bestWidth = Infinity;
  for (let cut = 1; cut < words.length; cut += 1) {
    const rows = [
      words.slice(0, cut).join(" "),
      ...split(words.slice(cut), count - 1, measure),
    ];
    const width = Math.max(...rows.map(measure));
    if (width < bestWidth) {
      best = rows;
      bestWidth = width;
    }
  }
  return best;
}

/** Só quebra quando uma linha passaria de `comfort`; até `most` linhas. */
export function fitLines(
  text: string,
  { comfort, measure = widthOf, most }: {
    comfort: number;
    measure?: Measure;
    most: number;
  },
): { lines: string[]; width: number } {
  const words = text.trim().split(/\s+/u);
  let lines = [words.join(" ")];
  let width = measure(lines[0]);
  for (let count = 2; count <= most && width > comfort; count += 1) {
    const next = split(words, count, measure);
    const nextWidth = Math.max(...next.map(measure));
    if (nextWidth >= width) break;
    lines = next;
    width = nextWidth;
  }
  return { lines, width };
}
