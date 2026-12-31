import type { AreaDesign } from "@/data";
import { petal, seeded, sparkle } from "@/features/loyalty/design/shapes";

import { areaColors } from "./areaPalette";
import { isNatural, type RecapArt } from "./recapArt";
import type { StoryContent } from "./recapCopy";

/**
 * O story (D-267, D-272), desenhado no aparelho: um filme curto com abertura,
 * um número por vez e um quadro final. O mesmo desenho serve à prévia, ao vídeo
 * e à imagem, que é o último quadro. O texto fica entre 250 e 1.580 pixels,
 * porque o Instagram cobre o resto.
 */
export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;
const TOP = 270;
const BOTTOM = 1570;
const SIDE = 88;
const INNER = STORY_WIDTH - SIDE * 2;
const OPENING = 2.7;
const EACH = 1.7;
const ENDING = 4.2;

export interface StoryFilm {
  draw: (context: CanvasRenderingContext2D, at: number) => void;
  /** Em segundos. */
  duration: number;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const outCubic = (value: number) => 1 - (1 - clamp(value)) ** 3;
const inOut = (value: number) => {
  const x = clamp(value);
  return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
};
/** Passa um pouco do ponto e volta. */
const outBack = (value: number) => {
  const x = clamp(value) - 1;
  return 1 + 2.2 * x ** 3 + 1.2 * x ** 2;
};

/** O que cai e brilha: tudo sai do tempo, e o mesmo instante é o mesmo quadro. */
const DUST = (() => {
  const next = seeded(2026);
  return Array.from({ length: 54 }, (_, index) => ({
    kind: index % 6 === 0 ? "sparkle" : index % 3 === 0 ? "petal" : "dot",
    phase: next() * Math.PI * 2,
    size: 0.5 + next(),
    speed: 40 + next() * 90,
    sway: 20 + next() * 60,
    x: next() * STORY_WIDTH,
    y: next() * STORY_HEIGHT,
  }));
})();
const PETAL = typeof Path2D === "undefined" ? null : new Path2D(petal(0, 0, 26, 32, 90));
const STAR = typeof Path2D === "undefined" ? null : new Path2D(sparkle(0, 0, 22));

export async function storyFilm(
  content: StoryContent,
  design: AreaDesign,
  art: Pick<RecapArt, "eyes" | "story">,
): Promise<StoryFilm> {
  const display = familyOf("--font-display");
  const text = familyOf("--font-body");
  const script = '"Pinyon Script", cursive';
  // Sem esperar, a primeira imagem sairia na letra do sistema.
  const [photos] = await Promise.all([
    Promise.all(
      [art.story.open, art.story.close, ...art.story.numbers].map(loadPhoto),
    ),
    Promise.all([
      document.fonts?.load(`600 100px ${display}`),
      document.fonts?.load(`700 40px ${text}`),
      document.fonts?.load(`400 100px ${script}`),
    ]).catch(() => undefined),
  ]);

  const colors = areaColors(design);
  // No Noturno o destaque é claro; o fundo escuro é que é a cara dele.
  const dark = design.theme === "nocturne";
  const back = dark ? colors.paper : colors.accent;
  const front = dark ? colors.ink : colors.onAccent;
  const strong = dark ? colors.accent : front;
  const hero = tinted(photos[0], back, 1180, "bottom", isNatural(art.story.open));
  const closing = tinted(
    photos[1],
    back,
    1000,
    "bottom",
    isNatural(art.story.close),
  );
  const numbers = photos
    .slice(2)
    .map((photo, index) =>
      tinted(photo, back, 860, undefined, isNatural(art.story.numbers[index])),
    );
  const { brand, footer, phrase, rows, title } = content;
  const duration = OPENING + rows.length * EACH + ENDING;

  function draw(context: CanvasRenderingContext2D, at: number) {
    const now = Math.min(duration, Math.max(0, at));
    const pen = penOf(context, { display, script, text });
    context.save();
    context.globalAlpha = 1;
    context.fillStyle = back;
    context.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);
    if (now < OPENING) opening(context, pen, now);
    rows.forEach((row, index) => {
      const start = OPENING + index * EACH;
      if (now >= start - 0.35 && now < start + EACH)
        number(context, pen, row, index, now - start);
    });
    if (now >= duration - ENDING - 0.35)
      ending(context, pen, now - (duration - ENDING));
    context.restore();
  }

  /** O olho se abre: a foto aparece por uma fenda que vira a tela. */
  function opening(context: CanvasRenderingContext2D, pen: Pen, at: number) {
    // O primeiro quadro já mostra a foto: é ele que vira a capa.
    const open = inOut((at + 0.45) / 1.5);
    context.save();
    eyelid(context, 540, 560, open);
    context.clip();
    photoAt(context, hero, 0, 0, 1.28 - 0.2 * outCubic(at / OPENING));
    context.restore();
    if (art.eyes) lashes(context, 540, 560, 420, 1, strong, 1 - open * 5);
    below(context, 860, () =>
      dust(context, at, front, strong, clamp((at - 0.6) / 0.8)),
    );
    pen.rise(title[0], SIDE, 1120, 210, (at - 0.75) / 0.7, { color: front, face: "script" });
    pen.digits(title[1], SIDE, 1400, 330, at - 1, strong);
    pen.rise(phrase, SIDE, 1500, 46, (at - 1.6) / 0.6, { color: front, face: "text", weight: 500 });
  }

  function number(
    context: CanvasRenderingContext2D,
    pen: Pen,
    { label, value }: StoryContent["rows"][number],
    index: number,
    at: number,
  ) {
    // Fundo claro e forte se alternam; a cena nova se abre por cima da outra.
    const light = index % 2 === 0;
    const ground = light ? (dark ? colors.surface : colors.paper) : back;
    const ink = light ? colors.ink : front;
    const mark = light ? colors.accent : strong;
    const left = index % 2 === 0;
    const middle = numbers[index % numbers.length];
    context.save();
    eyelid(context, left ? 760 : 320, 700, inOut((at + 0.35) / 0.75));
    context.clip();
    context.fillStyle = ground;
    context.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);
    disc(context, left ? 90 : 990, 1500, 460, colors.buddy, 0.28);

    // A foto, num arco que sobe.
    const lift = outCubic((at + 0.1) / 0.8);
    const x = left ? 330 : 0;
    context.save();
    context.beginPath();
    context.roundRect(x, 180 + (1 - lift) * 260, 750, 800, left ? [375, 0, 0, 0] : [0, 375, 0, 0]);
    context.clip();
    const zoom = 1.12 + 0.08 * clamp(at / EACH);
    context.drawImage(
      middle,
      x + 375 - (middle.width * zoom) / 2 + (left ? -1 : 1) * 60 * clamp(at / EACH),
      150,
      middle.width * zoom,
      middle.height * zoom,
    );
    context.restore();
    burst(context, left ? 330 : 750, 980, at - 0.35, mark);
    dust(context, at + index * 3, mark, mark, 0.8);
    pen.rise(label, SIDE, 1180, 62, (at - 0.12) / 0.45, { color: ink, face: "text", weight: 500 });
    // Número conta até o valor; palavra entra letra por letra.
    const counted = /^(\d+)(.*)$/u.exec(value);
    const shown = counted
      ? `${Math.round(Number(counted[1]) * outCubic((at - 0.2) / 0.8))}${counted[2]}`
      : value;
    pen.rise(shown, SIDE, 1380, 210, (at - 0.2) / 0.5, {
      color: mark,
      fitTo: value,
    });
    if (art.eyes) lashes(context, SIDE + 130, 1470, 130, clamp((at - 0.5) / 0.6), mark, 1);
    context.restore();
  }

  function ending(context: CanvasRenderingContext2D, pen: Pen, at: number) {
    context.save();
    eyelid(context, 540, 640, inOut((at + 0.35) / 0.9));
    context.clip();
    context.fillStyle = back;
    context.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);
    disc(context, 1000, 1500, 520, colors.buddy, 0.2);
    photoAt(context, closing, 0, 0, 1.12 - 0.08 * outCubic(at / ENDING));
    below(context, 720, () => dust(context, at + 7, front, strong, 0.9));

    if (brand)
      pen.rise(brand, SIDE, TOP + 30, 44, (at - 0.4) / 0.5, {
        color: front,
        face: "text",
        shadow: back,
        weight: 700,
      });
    pen.rise(title[0], SIDE, 850, 170, (at - 0.3) / 0.6, { color: front, face: "script" });
    pen.digits(title[1], SIDE - 8, 1060, 260, at - 0.45, strong);

    const boxHeight = footer ? 186 : 0;
    const from = 1106;
    const until = BOTTOM - boxHeight - (footer ? 30 : 0);
    const lines = Math.max(1, Math.ceil(rows.length / 2));
    const step = Math.min(footer ? 134 : 176, (until - from) / lines);
    rows.forEach(({ label, value }, index) => {
      const wide = rows.length % 2 === 1 && index === rows.length - 1;
      const x = SIDE + (index % 2) * (INNER / 2 + 16);
      const y = from + Math.floor(index / 2) * step;
      const width = wide ? INNER : INNER / 2 - 24;
      const part = (at - 0.8 - index * 0.14) / 0.55;
      pen.rise(label, x, y + step * 0.3, 34, part, { color: front, face: "text", weight: 500, width });
      pen.rise(value, x, y + step * 0.76, Math.min(76, step * 0.54), part - 0.1, { color: front, width });
    });
    if (rows.length === 0)
      pen.rise(phrase, SIDE, from + 60, 50, (at - 0.9) / 0.6, { color: front, face: "text", weight: 500 });

    if (footer) {
      const part = outBack((at - 1.5) / 0.6);
      if (at > 1.5) {
        const y = BOTTOM - boxHeight;
        context.save();
        context.globalAlpha = clamp((at - 1.5) / 0.25);
        context.translate(540, y + boxHeight / 2);
        context.scale(part, part);
        context.translate(-540, -(y + boxHeight / 2));
        context.fillStyle = dark ? colors.accent : colors.paper;
        context.beginPath();
        context.roundRect(SIDE - 26, y, INNER + 52, boxHeight, 44);
        context.fill();
        const ink = dark ? colors.onAccent : colors.ink;
        pen.rise(footer.label, SIDE + 14, y + 72, 34, 1, { color: ink, face: "text", weight: 500, width: INNER - 28 });
        pen.rise(footer.value, SIDE + 14, y + 142, 60, 1, { color: ink, width: INNER - 28 });
        context.restore();
      }
    }
    context.restore();
  }

  return { draw, duration };
}

/** O último quadro, em PNG. */
export async function storyStill(film: StoryFilm): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  film.draw(context, film.duration);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Empty image"))),
      "image/png",
    ),
  );
}

/** `var()` não vale dentro do canvas: usa a família já resolvida. */
function familyOf(token: string): string {
  const probe = document.createElement("span");
  probe.style.fontFamily = `var(${token})`;
  document.body.append(probe);
  const family = getComputedStyle(probe).fontFamily;
  probe.remove();
  return family && !family.includes("var(") ? family : "sans-serif";
}

/** Sem a foto, o story ainda sai: fica o fundo na cor dela. */
async function loadPhoto(source: string): Promise<HTMLImageElement | null> {
  const image = new Image();
  image.src = source;
  return image.decode().then(
    () => image,
    () => null,
  );
}

/** A foto na cor da página, com a borda de baixo sumindo no fundo. */
function tinted(
  image: HTMLImageElement | null,
  color: string,
  height: number,
  fade?: "bottom",
  /** A pele e os cílios continuam da cor que são. */
  natural = false,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = STORY_WIDTH;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context || !image) return canvas;
  const scale = Math.max(
    canvas.width / image.naturalWidth,
    height / image.naturalHeight,
  );
  const width = image.naturalWidth * scale;
  // O assunto de todas está em cima.
  context.drawImage(image, (canvas.width - width) / 2, 0, width, image.naturalHeight * scale);
  const wash = (mode: GlobalCompositeOperation, alpha: number) => {
    context.globalCompositeOperation = mode;
    context.globalAlpha = alpha;
    context.fillStyle = color;
    context.fillRect(0, 0, canvas.width, height);
    context.globalAlpha = 1;
  };
  wash("color", natural ? 0.1 : 0.42);
  wash("soft-light", natural ? 0.16 : 0.35);
  if (fade) {
    context.globalCompositeOperation = "destination-out";
    const gradient = context.createLinearGradient(0, height * 0.5, 0, height);
    gradient.addColorStop(0, "transparent");
    gradient.addColorStop(0.6, "rgb(0 0 0 / 0.8)");
    gradient.addColorStop(1, "rgb(0 0 0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, height);
  }
  return canvas;
}

function photoAt(
  context: CanvasRenderingContext2D,
  photo: HTMLCanvasElement,
  x: number,
  y: number,
  zoom: number,
) {
  const width = photo.width * zoom;
  context.drawImage(photo, x - (width - photo.width) / 2, y, width, photo.height * zoom);
}

/** Contorno de olho que abre até cobrir a tela. */
function eyelid(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  open: number,
) {
  const wide = 420 + 3200 * open;
  const tall = 3600 * open ** 1.6;
  context.beginPath();
  context.moveTo(x - wide, y);
  context.quadraticCurveTo(x, y - tall, x + wide, y);
  context.quadraticCurveTo(x, y + tall, x - wide, y);
}

/** Olho fechado, só o traço: a linha corre e os cílios crescem dela. */
function lashes(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  part: number,
  color: string,
  alpha: number,
) {
  if (part <= 0 || alpha <= 0) return;
  context.save();
  context.globalAlpha *= alpha;
  context.strokeStyle = color;
  context.lineCap = "round";
  context.lineWidth = Math.max(4, radius / 34);
  const from = Math.PI * 0.86;
  const to = Math.PI * 0.14;
  const middle = y - radius * 0.62;
  context.beginPath();
  context.arc(x, middle, radius, from, from + (to - from) * clamp(part * 1.8), true);
  context.stroke();
  for (let index = 0; index < 11; index += 1) {
    const grow = outBack((part * 1.8 - 0.5 - index * 0.06) / 0.5);
    if (part * 1.8 - 0.5 - index * 0.06 <= 0) continue;
    const angle = from + ((to - from) * (index + 0.5)) / 11;
    const length = radius * (0.3 + 0.12 * Math.sin((index / 10) * Math.PI)) * grow;
    const px = x + Math.cos(angle) * radius;
    const py = middle + Math.sin(angle) * radius;
    const lean = (index - 5) * 0.07;
    context.beginPath();
    context.moveTo(px, py);
    context.quadraticCurveTo(
      px + Math.cos(angle) * length * 0.7,
      py + Math.sin(angle) * length * 0.8,
      px + Math.cos(angle - lean) * length * 1.15,
      py + Math.sin(angle) * length * 0.72,
    );
    context.stroke();
  }
  context.restore();
}

function dust(
  context: CanvasRenderingContext2D,
  at: number,
  soft: string,
  bright: string,
  alpha: number,
) {
  if (alpha <= 0) return;
  const reach = STORY_HEIGHT + 120;
  for (const { kind, phase, size, speed, sway, x, y } of DUST) {
    const fall = ((y + speed * at) % reach) - 60;
    context.save();
    context.translate(x + Math.sin(at * 0.9 + phase) * sway, fall);
    if (kind === "petal" && PETAL) {
      context.rotate(phase + at * 0.7);
      // A pétala vira de lado enquanto cai.
      context.scale(size * 1.5, size * 1.5 * Math.cos(at * 1.3 + phase));
      context.globalAlpha *= 0.42 * alpha;
      context.fillStyle = soft;
      context.fill(PETAL);
    } else if (kind === "sparkle" && STAR) {
      const blink = 0.5 + 0.5 * Math.sin(at * 3 + phase);
      context.scale(size * (0.6 + blink), size * (0.6 + blink));
      context.globalAlpha *= (0.25 + 0.7 * blink) * alpha;
      context.fillStyle = bright;
      context.fill(STAR);
    } else {
      context.globalAlpha *= 0.4 * alpha;
      context.fillStyle = bright;
      context.beginPath();
      context.arc(0, 0, 4 * size, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }
}

/** O brilho fica fora da foto: em cima do rosto parece mancha ou piercing. */
function below(context: CanvasRenderingContext2D, top: number, draw: () => void) {
  context.save();
  context.beginPath();
  context.rect(0, top, STORY_WIDTH, STORY_HEIGHT - top);
  context.clip();
  draw();
  context.restore();
}

/** Estouro de brilhos quando o número chega. */
function burst(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  at: number,
  color: string,
) {
  if (at <= 0 || at > 1 || !STAR) return;
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2;
    const far = outCubic(at) * (190 + (index % 3) * 70);
    context.save();
    context.globalAlpha *= 1 - at;
    context.translate(x + Math.cos(angle) * far, y + Math.sin(angle) * far);
    context.scale(1.4 - at, 1.4 - at);
    context.fillStyle = color;
    context.fill(STAR);
    context.restore();
  }
}

function disc(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number,
) {
  context.save();
  context.globalAlpha *= alpha;
  context.fillStyle = color;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

type Pen = ReturnType<typeof penOf>;

function penOf(
  context: CanvasRenderingContext2D,
  faces: { display: string; script: string; text: string },
) {
  /** Escolhe o corpo que cabe na largura. */
  function fit(value: string, size: number, face: string, weight: number, width: number) {
    let corpo = size;
    do {
      context.font = `${weight} ${corpo}px ${face}`;
      corpo -= 2;
    } while (context.measureText(value).width > width && corpo > 24);
  }
  return {
    /** Um algarismo de cada vez, com um giro leve. */
    digits(value: string, x: number, y: number, size: number, at: number, color: string) {
      fit(value, size, faces.display, 600, INNER);
      let across = x;
      [...value].forEach((digit, index) => {
        const width = context.measureText(digit).width;
        const part = (at - index * 0.11) / 0.6;
        if (part > 0) {
          const come = outBack(part);
          context.save();
          context.globalAlpha *= clamp(part * 2);
          context.translate(across + width / 2, y + (1 - come) * size * 0.5);
          context.rotate((1 - come) * 0.16);
          context.fillStyle = color;
          context.fillText(digit, -width / 2, 0);
          context.restore();
        }
        across += width * 0.96;
      });
    },
    /** Sobe para o lugar enquanto aparece. */
    rise(
      value: string,
      x: number,
      y: number,
      size: number,
      part: number,
      {
        color,
        face = "display",
        fitTo = value,
        shadow,
        weight = 600,
        width = INNER,
      }: {
        color: string;
        face?: keyof typeof faces;
        /** Mede por este texto: o número que conta não muda de tamanho. */
        fitTo?: string;
        shadow?: string;
        weight?: number;
        width?: number;
      },
    ) {
      if (part <= 0 || !value) return;
      context.save();
      fit(fitTo, size, faces[face], face === "script" ? 400 : weight, width);
      context.globalAlpha *= clamp(part * 1.6);
      context.fillStyle = color;
      if (shadow) {
        context.shadowBlur = 26;
        context.shadowColor = shadow;
      }
      context.fillText(value, x, y + (1 - outCubic(part)) * size * 0.6, width);
      context.restore();
    },
  };
}
