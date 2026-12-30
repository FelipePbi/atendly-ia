import type { CSSProperties } from "react";

import type { AreaDesign } from "@/data";
import { readableInk } from "@/features/agenda/weekBarLabel";
import { mix } from "@/features/loyalty/design/cardPalette";
import {
  contrastRatio,
  darkenUntil,
  hexToRgb,
  hsvToRgb,
  lightenUntil,
  rgbToHex,
  rgbToHsv,
} from "@/shared/serviceColor";

/**
 * Cores da página da cliente (D-254). A profissional escolhe uma; daqui saem
 * papel, tinta, destaque e a cor companheira, sempre legíveis. Não seguem o
 * claro e o escuro do app: a página é da marca dela.
 */
export interface AreaColors {
  accent: string;
  /** Companheira do destaque, um passo ao lado na roda de cores. */
  buddy: string;
  ink: string;
  line: string;
  onAccent: string;
  paper: string;
  soft: string;
  surface: string;
  wash: string;
}

function shift(
  color: string,
  change: { h?: number; s?: number; v?: number },
): string {
  const hsv = rgbToHsv(hexToRgb(color));
  return rgbToHex(
    hsvToRgb({
      h: (hsv.h + (change.h ?? 0) + 360) % 360,
      s: change.s ?? hsv.s,
      v: change.v ?? hsv.v,
    }),
  );
}

/** Contraponto da cor: amarelo-manteiga para as quentes, rosado para as frias. */
function counterpoint(color: string, strength: number): string {
  const { h } = rgbToHsv(hexToRgb(color));
  const warm = h < 70 || h > 300;
  return mix(warm ? "#f2c46d" : "#f0b09a", color, strength);
}

const softOn = (ink: string, paper: string, amount: number) => {
  let soft = mix(ink, paper, amount);
  for (let step = amount; contrastRatio(soft, paper) < 4.7 && step > 0; ) {
    step -= 0.06;
    soft = mix(ink, paper, Math.max(0, step));
  }
  return soft;
};

/** O visual e, se a página tiver dia e noite, qual dos dois (D-271). */
export type AreaLook = AreaDesign & { night?: boolean };

export function areaColors({
  color,
  night,
  theme: model,
}: AreaLook): AreaColors {
  const { s } = rgbToHsv(hexToRgb(color));
  const tone = Math.min(1, s + 0.15);
  // De noite, todo modelo usa os tons do Noturno; ele, de dia, os do Jardim.
  const theme =
    night === undefined
      ? model
      : !night && model === "nocturne"
        ? "garden"
        : night && model !== "vivid"
          ? "nocturne"
          : model;
  if (night && model === "vivid") {
    // O topo é da cor forte dela, também de noite: só o resto escurece.
    const dark = areaColors({ color, theme: "nocturne" });
    const accent = lightenUntil(color, dark.paper, 3.2);
    return {
      ...dark,
      accent,
      buddy: counterpoint(color, 0.02),
      line: dark.ink,
      onAccent: readableInk([accent]),
    };
  }
  switch (theme) {
    case "nocturne": {
      const paper = shift(color, { s: Math.min(0.72, tone), v: 0.11 });
      const accent = lightenUntil(
        shift(color, { s: Math.min(0.5, s), v: 0.95 }),
        paper,
        7,
      );
      const ink = mix("#ffffff", color, 0.06);
      return {
        accent,
        buddy: shift(color, { h: 48, s: Math.max(0.45, s), v: 0.62 }),
        ink,
        line: mix(paper, "#ffffff", 0.16),
        onAccent: readableInk([accent]),
        paper,
        soft: softOn(ink, mix(paper, "#ffffff", 0.08), 0.34),
        surface: mix(paper, "#ffffff", 0.08),
        wash: shift(color, { s: Math.min(0.8, tone), v: 0.34 }),
      };
    }
    case "garden": {
      const paper = mix("#fffefb", color, 0.1);
      const accent = darkenUntil(color, paper, 4.8);
      const ink = shift(accent, { s: Math.min(0.6, tone), v: 0.2 });
      return {
        accent,
        buddy: mix(counterpoint(color, 0.1), "#ffffff", 0.12),
        ink,
        line: mix(paper, color, 0.24),
        onAccent: readableInk([accent]),
        paper,
        soft: softOn(ink, paper, 0.36),
        surface: "#ffffff",
        wash: mix(paper, color, 0.2),
      };
    }
    case "vivid": {
      const paper = mix("#fffdf6", color, 0.03);
      // Cor quase igual ao papel sumiria: escurece só o bastante para aparecer.
      const accent = darkenUntil(color, paper, 1.7);
      const ink = shift(color, { s: Math.min(0.5, tone), v: 0.12 });
      return {
        accent,
        buddy: counterpoint(color, 0.02),
        ink,
        line: ink,
        onAccent: readableInk([accent]),
        paper,
        soft: softOn(ink, paper, 0.26),
        surface: "#ffffff",
        wash: mix(paper, color, 0.18),
      };
    }
    default: {
      const paper = mix("#fbf7f0", color, 0.035);
      const accent = darkenUntil(color, paper, 5);
      const ink = shift(accent, { s: Math.min(0.45, tone), v: 0.16 });
      return {
        accent,
        buddy: mix(counterpoint(color, 0.12), paper, 0.15),
        ink,
        line: mix(paper, ink, 0.18),
        onAccent: readableInk([accent]),
        paper,
        soft: softOn(ink, paper, 0.36),
        surface: mix("#ffffff", color, 0.015),
        wash: mix(paper, color, 0.16),
      };
    }
  }
}

export function areaStyle(design: AreaLook): CSSProperties {
  return Object.fromEntries(
    Object.entries(areaColors(design)).map(([name, value]) => [
      `--area-${name.toLowerCase()}`,
      value,
    ]),
  );
}

export const AREA_THEME_OPTIONS: ReadonlyArray<{
  detail: string;
  label: string;
  value: AreaDesign["theme"];
}> = [
  { detail: "Revista de moda, com foto em arco", label: "Ateliê", value: "atelier" },
  { detail: "Escuro, com luzes em movimento", label: "Noturno", value: "nocturne" },
  { detail: "Leve, com ramos e pétalas", label: "Jardim", value: "garden" },
  { detail: "Cor forte e formas soltas", label: "Vibrante", value: "vivid" },
];

export const AREA_COLORS: ReadonlyArray<{ hex: string; label: string }> = [
  { hex: "#1c5a50", label: "Verde-petróleo" },
  { hex: "#6d7a3c", label: "Oliva" },
  { hex: "#b5552f", label: "Terracota" },
  { hex: "#a8803a", label: "Dourado" },
  { hex: "#c2506e", label: "Rosa" },
  { hex: "#8a2540", label: "Vinho" },
  { hex: "#8a5bb0", label: "Lilás" },
  { hex: "#4b3a9c", label: "Violeta" },
  { hex: "#2f5fae", label: "Azul" },
  { hex: "#2c2723", label: "Grafite" },
];

/** Cores prontas da retrospectiva (D-267). O Ateliê dá fundo cheio com texto claro; o Vibrante deixa o rosa claro. */
export const RECAP_PRESETS: { design: AreaDesign; label: string }[] = [
  { design: { color: "#f2a3bb", theme: "vivid" }, label: "Rosa" },
  { design: { color: "#1c5a50", theme: "atelier" }, label: "Verde" },
  { design: { color: "#8a5bb0", theme: "atelier" }, label: "Lilás" },
  { design: { color: "#a8803a", theme: "atelier" }, label: "Dourado" },
  { design: { color: "#2c2723", theme: "atelier" }, label: "Escuro" },
];
