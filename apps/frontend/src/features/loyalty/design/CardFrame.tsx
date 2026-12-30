import type { CardDesign } from "@/data";

import { maskOf } from "./CardBackdrop";

/** Cantos gravados, pintados com o metal do cartão; os outros são só CSS. */
const ENGRAVED: ReadonlySet<CardDesign["frame"]> = new Set([
  "botanical",
  "deco",
  "filigree",
  "floral",
  "lace",
]);

/** As molduras (D-254). */
export function CardFrame({ kind }: { kind: CardDesign["frame"] }) {
  return (
    <>
      <span aria-hidden="true" className="lcard-frame" />
      {ENGRAVED.has(kind) &&
        ["tl", "tr", "bl", "br"].map((place) => (
          <span
            aria-hidden="true"
            className={`lcard-corner is-${place}`}
            key={place}
            style={maskOf(`corner-${kind}`)}
          />
        ))}
    </>
  );
}
