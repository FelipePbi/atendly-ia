import type { CSSProperties } from "react";

import { BusinessLogoImage } from "@/features/loyalty/BusinessLogo";
import { fitLines } from "@/features/loyalty/design/fitLines";

/**
 * O nome do negócio no topo da página, na letra e na cor do modelo. É o único
 * lugar da página que o escreve, então ele é grande. Quebra em linhas
 * equilibradas e encolhe até caber, sem cortar nem sair da tela.
 */

/** Mais larga que 13 `em`, a linha ficaria pequena demais num celular. */
export const brandLines = (name: string) =>
  fitLines(name, { comfort: 13, most: 3 });

export function BrandName({
  logo,
  name,
}: {
  logo: string | null;
  name: string;
}) {
  if (!name && !logo) return null;
  const { lines, width } = brandLines(name);
  return (
    <div className="area-brand">
      <BusinessLogoImage logo={logo} />
      {name && (
        <p style={{ "--brand-width": width.toFixed(2) } as CSSProperties}>
          {lines.map((line, index) => (
            <span key={index}>
              {index > 0 && " "}
              {line}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
