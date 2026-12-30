import { useEffect } from "react";

import type { AreaDesign } from "@/data";
import { AREA_THEMES } from "@/data";

import { areaColors, type AreaLook } from "./areaPalette";

/**
 * A cor da última página aberta neste aparelho: o loading já nasce com ela na
 * próxima vez. Só modelo e cor, nada de quem é a cliente.
 */
const KEY = "avenly.area-look";

export function rememberedLook():
  | (AreaDesign & { sky?: boolean })
  | null {
  try {
    const { color, sky, theme } = JSON.parse(
      localStorage.getItem(KEY) ?? "{}",
    ) as Partial<AreaDesign & { sky: boolean }>;
    return color && /^#[0-9a-f]{6}$/iu.test(color) && theme && AREA_THEMES.includes(theme)
      ? { color, theme, ...(sky === true ? { sky } : {}) }
      : null;
  } catch {
    return null;
  }
}

/** `sky`: a página tem dia e noite, e o loading também. */
export function rememberLook({ color, theme }: AreaDesign, sky = false): void {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ color, theme, ...(sky ? { sky } : {}) }),
    );
  } catch {
    // Navegação privada: o loading só fica neutro.
  }
}

/**
 * Pinta as bordas do navegador com a cor da página (D-264). O Safari antigo e o
 * Chrome leem `theme-color`; o Safari novo ignora a marca e usa o fundo do
 * `body`, que também aparece quando se puxa a página além do fim.
 *
 * No Vibrante a abertura é da cor forte e o resto é claro: a borda acompanha o
 * que está na tela.
 */
export function useBrowserColor(look: AreaLook | null, hero: boolean): void {
  const color = look?.color;
  const theme = look?.theme;
  const night = look?.night;
  useEffect(() => {
    if (!color || !theme) return;
    const { accent, paper } = areaColors({ color, night, theme });
    const { body, documentElement: html } = document;
    const metas = [
      ...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
    ];
    const before = {
      body: body.style.backgroundColor,
      html: html.style.backgroundColor,
      metas: metas.map((meta) => meta.content),
    };
    const paint = (value: string) => {
      html.style.backgroundColor = value;
      body.style.backgroundColor = value;
      for (const meta of metas) meta.content = value;
    };
    const strong = theme === "vivid" && hero;
    paint(strong ? accent : paper);
    const top = strong ? document.querySelector(".area-hero") : null;
    const watcher =
      top && typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(([entry]) =>
            paint(entry.isIntersecting ? accent : paper),
          )
        : null;
    if (top) watcher?.observe(top);
    return () => {
      watcher?.disconnect();
      html.style.backgroundColor = before.html;
      body.style.backgroundColor = before.body;
      metas.forEach((meta, index) => {
        meta.content = before.metas[index];
      });
    };
  }, [color, hero, night, theme]);
}
