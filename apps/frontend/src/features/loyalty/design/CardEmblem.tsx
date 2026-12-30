import type { CardDesign } from "@/data";

import { maskOf } from "./CardBackdrop";

/**
 * O topo do cartão: a gravura pintada com o metal dele (D-254) ou a imagem que
 * a profissional enviou (D-261), que ela também pode pintar.
 */
export function CardEmblem({
  art = null,
  kind,
  tint = false,
}: {
  art?: string | null;
  kind: CardDesign["emblem"];
  tint?: boolean;
}) {
  if (kind === "own") {
    if (!art) return null;
    const mask = `url(${art})`;
    return (
      <span
        aria-hidden="true"
        className={tint ? "lcard-own is-tinted" : "lcard-own"}
        style={tint ? { WebkitMaskImage: mask, maskImage: mask } : undefined}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- vem dentro da resposta, sem endereço para otimizar. */}
        <img alt="" src={art} />
      </span>
    );
  }
  if (kind === "none") return null;
  return (
    <span
      aria-hidden="true"
      className="lcard-emblem"
      style={maskOf(`emblem-${kind}`)}
    />
  );
}
