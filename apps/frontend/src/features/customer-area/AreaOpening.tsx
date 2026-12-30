import type { CSSProperties } from "react";

import type { AreaDesign } from "@/data";
import { sparkle } from "@/features/loyalty/design/shapes";

import { areaStyle } from "./areaPalette";
import type { OpeningPhase } from "./useOpening";

const STAMPS = [0, 1, 2, 3, 4];
const BURST = Array.from({ length: 28 }, (_, index) => index);

/**
 * O loading e a entrada (D-264). Na área da cliente, um cartão que se carimba;
 * no convite, um presente que treme. Quando a página chega, o cartão vira e o
 * presente se abre, e ela aparece num círculo que cresce dali.
 */
export function AreaOpening({
  kind,
  label,
  look,
  phase,
}: {
  kind: "card" | "gift";
  label: string;
  /** Cores da página, assim que se sabem. */
  look: AreaDesign | null;
  phase: OpeningPhase;
}) {
  if (phase === "done") return null;
  return (
    <div
      className="area-open"
      data-kind={kind}
      data-phase={phase}
      style={look ? areaStyle(look) : undefined}
    >
      <div className="area-open-scene">
        <span aria-hidden="true" className="area-open-halo" />
        {kind === "card" ? (
          <div aria-hidden="true" className="area-open-card">
            <span className="area-open-shine" />
            <div>
              {STAMPS.map((stamp) => (
                <i key={stamp} style={{ "--stamp": stamp } as CSSProperties}>
                  <svg viewBox="0 0 24 24">
                    <path d={sparkle(12, 12, 8)} />
                  </svg>
                </i>
              ))}
            </div>
          </div>
        ) : (
          <div aria-hidden="true" className="area-open-gift">
            <span className="area-open-light" />
            <span className="area-open-lid">
              <b />
              <b />
            </span>
            <span className="area-open-box" />
          </div>
        )}
        {/* Some sem sair do lugar: sem ele, o desenho pulava. */}
        <p role="status">{phase === "loading" ? label : "\u00a0"}</p>
      </div>
      {phase === "opening" && (
        <span aria-hidden="true" className="area-open-burst">
          {BURST.map((piece) => (
            <i
              key={piece}
              style={
                {
                  "--far": 34 + ((piece * 17) % 30),
                  "--turn": `${(piece * 360) / BURST.length}deg`,
                } as CSSProperties
              }
            />
          ))}
        </span>
      )}
    </div>
  );
}
