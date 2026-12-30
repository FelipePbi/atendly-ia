import { BUSINESS_LOGO_MAX_BYTES } from "@/data";

/** Dobro do maior tamanho em que ela aparece, para tela de alta densidade. */
const TARGET_SIDE = 400;
const SMALLEST_SIDE = 96;
const LARGEST_FILE = 20 * 1024 * 1024;

/** Mensagem pronta para a tela. */
export class LogoError extends Error {}

/**
 * Deixa a imagem escolhida pequena e em JPEG, no próprio aparelho (D-252).
 * Redesenhar também tira o que a foto traz escondido, como o lugar onde foi
 * tirada. Fundo transparente ganha branco, ou escuro quando a logo é clara: sem
 * isso, a logo branca sumiria.
 */
export async function prepareLogo(file: File): Promise<string> {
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
    const { naturalHeight, naturalWidth } = image;
    if (Math.max(naturalHeight, naturalWidth) < SMALLEST_SIDE) {
      throw new LogoError(
        `Esta imagem é pequena demais e ficaria borrada. Escolha uma com pelo menos ${SMALLEST_SIDE} pixels.`,
      );
    }
    const scale = Math.min(
      1,
      TARGET_SIDE / Math.max(naturalHeight, naturalWidth),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new LogoError("Este navegador não prepara imagens.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    // Pinta por trás do que já está desenhado.
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = logoBackground(data);
    context.fillRect(0, 0, canvas.width, canvas.height);
    for (const quality of [0.92, 0.8, 0.6]) {
      const logo = canvas.toDataURL("image/jpeg", quality);
      if (logo.length * 0.75 <= BUSINESS_LOGO_MAX_BYTES) return logo;
    }
    throw new LogoError("Não foi possível reduzir esta imagem. Escolha outra.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Fundo para os pontos RGBA da imagem: escuro só para logo clara recortada. */
export function logoBackground(pixels: ArrayLike<number>): string {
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
  return hasHoles && visible > 0 && light / visible > 0.8
    ? "#1f1f1f"
    : "#ffffff";
}
