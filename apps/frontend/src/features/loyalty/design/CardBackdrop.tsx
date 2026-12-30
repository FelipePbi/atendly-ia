import type { CSSProperties, ReactNode } from "react";

import type { CardDesign } from "@/data";

import { polar, seeded, sparkle, wave } from "./shapes";

/**
 * Os fundos do cartão (D-254). Cada um ocupa 340×214 e é cortado para caber; o
 * meio fica mais calmo que as bordas, porque é ali que se lê.
 */
const W = 340;
const H = 214;
const line = (from: number[], to: number[]) =>
  `M${from.join(" ")}L${to.join(" ")}`;

const TERRAZZO = (() => {
  const next = seeded(73);
  return Array.from({ length: 74 }, (_, index) => {
    const x = next() * W;
    const y = next() * H;
    const size = 3 + next() * 9;
    const sides = 4 + Math.floor(next() * 3);
    const turn = next() * 360;
    const points = Array.from({ length: sides }, (_side, side) =>
      polar(x, y, size * (0.6 + next() * 0.6), turn + (side * 360) / sides),
    );
    // No meio, só metade das pedras: ali ficam os selos.
    const center = Math.abs(x - W / 2) < 105 && Math.abs(y - H / 2) < 66;
    return {
      hidden: center && index % 4 !== 0,
      path: `M${points.map((point) => point.join(" ")).join("L")}Z`,
      tone: ["tint", "glow", "deep", "foil"][index % 4],
    };
  }).filter((chip) => !chip.hidden);
})();

const NIGHT = (() => {
  const next = seeded(2027);
  return Array.from({ length: 70 }, () => ({
    r: 0.4 + next() * 1.1,
    twinkle: next() > 0.72,
    x: next() * W,
    y: next() * H,
  }));
})();

const DECO = (() => {
  const fans: string[] = [];
  const size = 34;
  for (let row = 0; row < 10; row += 1) {
    for (let column = -1; column < 7; column += 1) {
      const x = column * size * 2 + (row % 2 ? size : 0);
      const y = 34 + row * size * 0.62;
      for (const part of [1, 0.74, 0.48, 0.22]) {
        const r = size * part;
        fans.push(`M${x - r} ${y}A${r} ${r} 0 0 1 ${x + r} ${y}`);
      }
    }
  }
  return fans.join("");
})();

const RAYS = Array.from({ length: 26 }, (_, index) => {
  const [ax, ay] = polar(W / 2, 40, 330, index * (360 / 26));
  const [bx, by] = polar(W / 2, 40, 330, index * (360 / 26) + 360 / 52);
  return `M${W / 2} 40L${ax} ${ay}L${bx} ${by}Z`;
}).join("");

const WAVES = Array.from({ length: 19 }, (_, index) =>
  wave(-8 + index * 13, W, 7, index * 0.22, 34),
);

const FACETS = [
  line([0, 62], [96, 0]),
  line([0, 118], [148, 0]),
  line([0, 26], [74, 214]),
  line([24, 0], [0, 156]),
  line([340, 150], [246, 214]),
  line([340, 92], [196, 214]),
  line([340, 186], [272, 0]),
  line([318, 214], [340, 58]),
  line([228, 0], [340, 74]),
  line([0, 176], [108, 214]),
];

function shapesOf(kind: CardDesign["backdrop"]): ReactNode {
  switch (kind) {
    case "terrazzo":
      return TERRAZZO.map((chip) => (
        <path
          className={`card-fill-${chip.tone}`}
          d={chip.path}
          key={chip.path}
          opacity={chip.tone === "foil" ? 0.9 : 0.75}
        />
      ));
    case "facets":
      return (
        <>
          <path className="card-fill-tint" d="M0 0H96L0 62Z" opacity="0.38" />
          <path className="card-fill-tint" d="M340 214H246l94-64Z" opacity="0.38" />
          <path className="card-fill-glow" d="M96 0h52L0 118V62Z" opacity="0.34" />
          <path className="card-fill-glow" d="M246 214h-50L340 92v58Z" opacity="0.34" />
          <path className="card-fill-tint" d="M340 0h-112l112 74Z" opacity="0.18" />
          {FACETS.map((path) => (
            <path className="card-stroke" d={path} key={path} opacity="0.85" strokeWidth="0.8" />
          ))}
        </>
      );
    case "night":
      return (
        <>
          <ellipse className="card-fill-tint" cx="60" cy="20" opacity="0.32" rx="150" ry="70" transform="rotate(-18 60 20)" />
          <ellipse className="card-fill-tint" cx="300" cy="210" opacity="0.36" rx="140" ry="64" transform="rotate(-18 300 210)" />
          {NIGHT.map((dot) => (
            <circle className="card-fill-ink" cx={dot.x} cy={dot.y} key={`${dot.x}`} opacity={dot.twinkle ? 0.95 : 0.5} r={dot.r} />
          ))}
          {[[34, 44, 8], [306, 38, 11], [24, 168, 6], [312, 160, 8], [278, 74, 4], [66, 26, 4]].map(([x, y, size]) => (
            <path className="card-fill-foil card-twinkle" d={sparkle(x, y, size)} key={x} />
          ))}
          <path className="card-stroke" d="M22 92 48 112 38 142 66 158M286 104l22 14 -6 26" opacity="0.5" strokeWidth="0.6" />
        </>
      );
    case "waves":
      return WAVES.map((path, index) => (
        <path
          className={index % 3 === 0 ? "card-stroke" : "card-stroke-tint"}
          d={path}
          key={path}
          opacity={index % 3 === 0 ? 0.5 : 0.75}
          strokeWidth={index % 3 === 0 ? 0.7 : 1.4}
        />
      ));
    case "deco":
      return (
        <>
          <path className="card-stroke-tint" d={DECO} opacity="0.85" strokeWidth="1.2" />
          <path className="card-stroke" d={DECO} opacity="0.16" strokeWidth="0.5" />
        </>
      );
    case "aurora":
      return (
        <>
          <ellipse className="card-fill-tint card-blur" cx="40" cy="30" rx="120" ry="70" />
          <ellipse className="card-fill-glow card-blur" cx="250" cy="10" rx="110" ry="60" />
          <ellipse className="card-fill-tint card-blur" cx="310" cy="190" rx="120" ry="76" />
          <ellipse className="card-fill-shine card-blur" cx="90" cy="210" opacity="0.5" rx="90" ry="46" />
        </>
      );
    case "rays":
      return (
        <>
          <path className="card-fill-tint" d={RAYS} opacity="0.36" />
          <circle className="card-fill-tint" cx={W / 2} cy="40" opacity="0.4" r="34" />
        </>
      );
    default:
      return null;
  }
}

/**
 * Texturas fotográficas em máscara: a imagem diz só onde há luz e onde há
 * sombra, e o cartão pinta com as cores dele. Por isso a mesma seda serve em
 * qualquer cor.
 */
const TEXTURES: Partial<
  Record<
    CardDesign["backdrop"],
    ReadonlyArray<{ file: string; paint: string }>
  >
> = {
  ink: [
    { file: "ink-wash", paint: "tint" },
    { file: "ink-edge", paint: "metal" },
  ],
  marble: [
    { file: "marble-cloud", paint: "cloud" },
    { file: "marble-vein", paint: "metal" },
  ],
  petals: [
    { file: "petals-low", paint: "low" },
    { file: "petals-high", paint: "high" },
  ],
  shade: [{ file: "shade", paint: "shade" }],
  silk: [
    { file: "silk-low", paint: "low" },
    { file: "silk-high", paint: "high" },
  ],
};

export function maskOf(file: string): CSSProperties {
  const image = `url(/loyalty/${file}.webp)`;
  return { WebkitMaskImage: image, maskImage: image };
}

export function CardBackdrop({ kind }: { kind: CardDesign["backdrop"] }) {
  const layers = TEXTURES[kind];
  if (layers)
    return layers.map(({ file, paint }) => (
      <span
        aria-hidden="true"
        className={`lcard-texture is-${paint}`}
        key={file}
        style={maskOf(file)}
      />
    ));
  return (
    <svg
      aria-hidden="true"
      className="lcard-backdrop"
      preserveAspectRatio="xMidYMid slice"
      viewBox={`0 0 ${W} ${H}`}
    >
      {shapesOf(kind)}
    </svg>
  );
}
