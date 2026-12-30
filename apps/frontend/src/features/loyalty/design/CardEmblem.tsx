import type { CardDesign } from "@/data";

import { maskOf } from "./CardBackdrop";

/** Ilustração do topo do cartão (D-254): gravura pintada com o metal dele. */
export function CardEmblem({ kind }: { kind: CardDesign["emblem"] }) {
  if (kind === "none") return null;
  return (
    <span
      aria-hidden="true"
      className="lcard-emblem"
      style={maskOf(`emblem-${kind}`)}
    />
  );
}
