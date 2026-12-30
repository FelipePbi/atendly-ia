import { type CSSProperties, useId, useState } from "react";

import type { AreaDesign } from "@/data";

import { areaColors } from "./areaPalette";

/**
 * As cores da retrospectiva (D-267). Poucas e prontas, e valem só aqui e na
 * imagem: a página e o convite não mudam. Por isso não dependem de a
 * profissional deixar a cliente personalizar a página.
 */
const KEY = "avenly.recap-color";
/** O Ateliê dá fundo cheio com texto claro; o Vibrante deixa o rosa claro. */
const PRESETS: RecapColor[] = [
  { design: { color: "#f2a3bb", theme: "vivid" }, label: "Rosa" },
  { design: { color: "#1c5a50", theme: "atelier" }, label: "Verde" },
  { design: { color: "#8a5bb0", theme: "atelier" }, label: "Lilás" },
  { design: { color: "#a8803a", theme: "atelier" }, label: "Dourado" },
  { design: { color: "#2c2723", theme: "atelier" }, label: "Escuro" },
];

export interface RecapColor {
  design: AreaDesign;
  label: string;
}

/** A da página vem primeiro, e uma pronta igual a ela não se repete. */
export function recapColors(page: AreaDesign): RecapColor[] {
  const { accent } = areaColors(page);
  return [
    { design: page, label: "Cor da página" },
    ...PRESETS.filter(({ design }) => areaColors(design).accent !== accent),
  ];
}

/** A escolha fica no aparelho: reabrir não volta para a cor da página. */
export function useRecapColor(page: AreaDesign) {
  const [label, setLabel] = useState<string | null>(() => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  });
  const colors = recapColors(page);
  const current = colors.find((color) => color.label === label) ?? colors[0];
  function choose(next: string) {
    setLabel(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Navegação privada: vale até fechar.
    }
  }
  return { choose, colors, current };
}

export function RecapColors({
  choose,
  colors,
  current,
}: ReturnType<typeof useRecapColor>) {
  const name = useId();
  return (
    <fieldset className="recap-colors">
      <legend>Cor</legend>
      <div>
        {colors.map(({ design, label }) => (
          <label
            key={label}
            style={{ "--swatch": areaColors(design).accent } as CSSProperties}
            title={label}
          >
            <input
              checked={label === current.label}
              name={name}
              onChange={() => choose(label)}
              type="radio"
            />
            <span aria-hidden="true" />
            <span className="sr-only">{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
