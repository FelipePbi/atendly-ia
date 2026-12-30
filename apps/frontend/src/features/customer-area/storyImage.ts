import type { AreaDesign } from "@/data";
import { sparkle } from "@/features/loyalty/design/shapes";

import { areaColors } from "./areaPalette";
import type { StoryContent } from "./recapCopy";

/**
 * A imagem do story (D-267), montada no aparelho: nada vai para a Avenly. O
 * miolo fica entre 250 e 1.580 pixels, porque o Instagram cobre o resto.
 */
export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;
const TOP = 270;
const BOTTOM = 1570;
const SIDE = 96;
const INNER = STORY_WIDTH - SIDE * 2;

export async function storyImage(
  content: StoryContent,
  design: AreaDesign,
): Promise<Blob> {
  const fonts = familyOf("--font-display");
  const text = familyOf("--font-body");
  // Sem esperar, a primeira imagem sairia na letra do sistema.
  await Promise.all([
    document.fonts?.load(`600 100px ${fonts}`),
    document.fonts?.load(`700 40px ${text}`),
  ]).catch(() => undefined);
  const canvas = document.createElement("canvas");
  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  draw(context, content, design, { display: fonts, text });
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

function draw(
  context: CanvasRenderingContext2D,
  { brand, footer, rows, title }: StoryContent,
  design: AreaDesign,
  fonts: { display: string; text: string },
) {
  const colors = areaColors(design);
  // No Noturno o destaque é claro; o fundo escuro é que é a cara dele.
  const dark = design.theme === "nocturne";
  const back = dark ? colors.paper : colors.accent;
  const front = dark ? colors.ink : colors.onAccent;
  const strong = dark ? colors.accent : front;
  context.fillStyle = back;
  context.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

  const shape = (path: string, color: string, alpha: number) => {
    context.globalAlpha = alpha;
    context.fillStyle = color;
    context.fill(new Path2D(path));
    context.globalAlpha = 1;
  };
  const disc = (x: number, y: number, radius: number, color: string, alpha: number) => {
    context.globalAlpha = alpha;
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  };
  disc(980, 180, 420, colors.buddy, 0.32);
  disc(60, 1780, 480, colors.buddy, 0.24);
  shape(sparkle(890, 360, 120), front, 0.9);
  shape(sparkle(740, 236, 40), front, 0.6);
  shape(sparkle(990, 1500, 90), front, 0.45);

  /** Escreve encolhendo até caber na largura. */
  const write = (
    value: string,
    y: number,
    size: number,
    { color = front, display = true, weight = 600, width = INNER, x = SIDE } = {},
  ) => {
    let fit = size;
    const face = display ? fonts.display : fonts.text;
    do {
      context.font = `${weight} ${fit}px ${face}`;
      fit -= 2;
    } while (context.measureText(value).width > width && fit > 26);
    context.fillStyle = color;
    context.textBaseline = "alphabetic";
    context.fillText(value, x, y, width);
  };

  if (brand) write(brand, TOP + 40, 46, { display: false, weight: 700, width: 600 });
  write(title[0], TOP + 210, 150);
  write(title[1], TOP + 470, 330, { color: strong });

  const footerHeight = footer ? 210 : 0;
  const from = TOP + 560;
  const room = BOTTOM - footerHeight - (footer ? 50 : 0) - from;
  const step = Math.min(190, room / Math.max(1, rows.length));
  rows.forEach(({ label, value }, index) => {
    const y = from + index * step;
    context.globalAlpha = 0.35;
    context.fillStyle = front;
    context.fillRect(SIDE, y, INNER, 2);
    context.globalAlpha = 1;
    write(label, y + step * 0.32, 36, { display: false, weight: 500 });
    write(value, y + step * 0.78, Math.min(82, step * 0.46));
  });

  if (footer) {
    const y = BOTTOM - footerHeight;
    context.fillStyle = dark ? colors.accent : colors.paper;
    context.beginPath();
    context.roundRect(SIDE - 26, y, INNER + 52, footerHeight, 44);
    context.fill();
    const color = dark ? colors.onAccent : colors.ink;
    write(footer.label, y + 78, 36, { color, display: false, weight: 500 });
    write(footer.value, y + 156, 66, { color });
  }
}
