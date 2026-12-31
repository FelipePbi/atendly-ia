import {
  AREA_COVER_MAX_BYTES,
  BUSINESS_LOGO_MAX_BYTES,
  CARD_ART_MAX_BYTES,
} from "@/data";

/** `side` é o dobro do maior tamanho em que aparece, para tela de alta densidade. */
const LOGO = { bytes: BUSINESS_LOGO_MAX_BYTES, side: 400, smallest: 96 };
const COVER = { bytes: AREA_COVER_MAX_BYTES, side: 1_200, smallest: 480 };
const LARGEST_FILE = 20 * 1024 * 1024;

/** Mensagem pronta para a tela. */
export class LogoError extends Error {}

/** Abre o arquivo escolhido e o entrega para desenhar. */
async function withImage<T>(
  file: File,
  smallest: number,
  work: (image: HTMLImageElement) => T,
): Promise<T> {
  if (!file.type.startsWith("image/")) {
    throw new LogoError("Escolha uma imagem, como JPG ou PNG.");
  }
  if (file.size > LARGEST_FILE) {
    throw new LogoError("Esta imagem é grande demais. Escolha uma de até 20 MB.");
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new LogoError(
        "Não foi possível abrir esta imagem. Tente em JPG ou PNG.",
      );
    });
    if (Math.max(image.naturalHeight, image.naturalWidth) < smallest) {
      throw new LogoError(
        `Esta imagem é pequena demais e ficaria borrada. Escolha uma com pelo menos ${smallest} pixels.`,
      );
    }
    return work(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function contextOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (!context) throw new LogoError("Este navegador não prepara imagens.");
  return context;
}

/**
 * Deixa a imagem escolhida pequena e em JPEG, no próprio aparelho (D-252).
 * Redesenhar também tira o que a foto traz escondido, como o lugar onde foi
 * tirada. Fundo transparente ganha branco, ou escuro quando a logo é clara.
 */
function prepare(
  file: File,
  { bytes, side, smallest }: typeof LOGO,
): Promise<string> {
  return withImage(file, smallest, (image) => {
    const { naturalHeight, naturalWidth } = image;
    const scale = Math.min(1, side / Math.max(naturalHeight, naturalWidth));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(naturalHeight * scale));
    const context = contextOf(canvas);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    // Pinta por trás do que já está desenhado.
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = logoBackground(data);
    context.fillRect(0, 0, canvas.width, canvas.height);
    for (const quality of [0.92, 0.8, 0.6, 0.45]) {
      const logo = canvas.toDataURL("image/jpeg", quality);
      if (logo.length * 0.75 <= bytes) return logo;
    }
    throw new LogoError("Não foi possível reduzir esta imagem. Escolha outra.");
  });
}

/**
 * A imagem do cartão (D-261) fica em PNG, com o fundo transparente. A sobra
 * vazia em volta sai: com ela, o tamanho e o lado que a profissional escolhe
 * não bateriam com o que aparece.
 */
export const prepareArt = (file: File) =>
  withImage(file, 96, (image) => trimmedPng(image, CARD_ART_MAX_BYTES, 600));

/** PNG sem a sobra vazia em volta, no maior tamanho que couber em `bytes`. */
function trimmedPng(
  image: HTMLImageElement,
  bytes: number,
  largest: number,
): string {
  const { naturalHeight, naturalWidth } = image;
  const first = Math.min(1, 1_600 / Math.max(naturalHeight, naturalWidth));
  const whole = document.createElement("canvas");
  whole.width = Math.max(1, Math.round(naturalWidth * first));
  whole.height = Math.max(1, Math.round(naturalHeight * first));
  const context = contextOf(whole);
  context.drawImage(image, 0, 0, whole.width, whole.height);
  const box = visibleBox(
    context.getImageData(0, 0, whole.width, whole.height).data,
    whole.width,
  );
  if (!box) {
    throw new LogoError("Esta imagem está vazia. Escolha outra.");
  }
  for (const part of [1, 0.8, 0.6, 0.44, 0.3]) {
    const side = largest * part;
    const scale = Math.min(1, side / Math.max(box.width, box.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(box.width * scale));
    canvas.height = Math.max(1, Math.round(box.height * scale));
    const small = contextOf(canvas);
    small.imageSmoothingQuality = "high";
    small.drawImage(
      whole,
      box.left,
      box.top,
      box.width,
      box.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const art = canvas.toDataURL("image/png");
    if (art.length * 0.75 <= bytes) return art;
  }
  throw new LogoError("Não foi possível reduzir esta imagem. Escolha outra.");
}

/** O retângulo com alguma coisa visível, nos pontos RGBA de uma imagem. */
export function visibleBox(
  pixels: ArrayLike<number>,
  width: number,
): { height: number; left: number; top: number; width: number } | null {
  const height = pixels.length / 4 / width;
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (pixels[(y * width + x) * 4 + 3] <= 8) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return right < 0
    ? null
    : { height: bottom - top + 1, left, top, width: right - left + 1 };
}

/**
 * Logo recortada continua sem fundo (D-273): o branco que ela ganhava virava uma
 * caixa em cima do cartão. A muito clara é exceção, e leva fundo escuro: sem
 * ele, sumiria na página clara.
 */
export async function prepareLogo(file: File): Promise<string> {
  const cutOut = await withImage(file, LOGO.smallest, (image) => {
    const { naturalHeight, naturalWidth } = image;
    const scale = Math.min(1, 200 / Math.max(naturalHeight, naturalWidth));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(naturalHeight * scale));
    const context = contextOf(canvas);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    return staysCutOut(data) ? trimmedPng(image, LOGO.bytes, LOGO.side) : null;
  });
  return cutOut ?? prepare(file, LOGO);
}
/** Foto de capa da página da cliente (D-254). */
export const prepareCover = (file: File) => prepare(file, COVER);

/** Tem fundo transparente, e se lê sem um. */
export function staysCutOut(pixels: ArrayLike<number>): boolean {
  const { hasHoles, light } = lightOf(pixels);
  return hasHoles && light <= 0.8;
}

/** Fundo para os pontos RGBA da imagem: escuro só para logo clara recortada. */
export function logoBackground(pixels: ArrayLike<number>): string {
  const { hasHoles, light } = lightOf(pixels);
  return hasHoles && light > 0.8 ? "#1f1f1f" : "#ffffff";
}

function lightOf(pixels: ArrayLike<number>) {
  let light = 0;
  let visible = 0;
  for (let at = 0; at < pixels.length; at += 4) {
    const alpha = pixels[at + 3] / 255;
    visible += alpha;
    light +=
      (alpha *
        (0.299 * pixels[at] + 0.587 * pixels[at + 1] + 0.114 * pixels[at + 2])) /
      255;
  }
  const hasHoles = visible < (pixels.length / 4) * 0.98;
  return { hasHoles, light: visible > 0 ? light / visible : 0 };
}
