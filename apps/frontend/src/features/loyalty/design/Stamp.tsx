import type { ReactNode } from "react";

import type { CardDesign } from "@/data";

import { flower, petal, polar, scallop, sparkle, star } from "./shapes";

/** Formato e marca do selo (D-254), em 40×40. */
type Shape = CardDesign["stampShape"];
type Mark = CardDesign["stampMark"];

const HEART =
  "M20 35C9 27 4 20.5 4 14.5 4 9 8 5.5 12.5 5.5c3.2 0 6 1.8 7.5 4.8 1.5-3 4.3-4.8 7.5-4.8C32 5.5 36 9 36 14.5 36 20.5 31 27 20 35Z";
const OUTLINES: Record<Shape, string> = {
  arch: "M6 36V19a14 14 0 0 1 28 0v17Z",
  bottle:
    "M16 3h8a1 1 0 0 1 1 1l1 10h-12l1-10a1 1 0 0 1 1-1ZM12.5 15.5h15c4 0 5.5 3 5.5 6V32c0 3-2 5-5 5H12c-3 0-5-2-5-5V21.5c0-3 1.5-6 5.5-6Z",
  circle: "M20 3.5a16.5 16.5 0 1 0 .01 0Z",
  diamond: "M20 2 38 20 20 38 2 20Z",
  flower: scallop(20, 20, 15.5, 6, 3.6),
  heart: HEART,
  hexagon: `M${[30, 90, 150, 210, 270, 330].map((turn) => polar(20, 20, 17.5, turn).join(" ")).join("L")}Z`,
  pearl: "M20 6.5a13.5 13.5 0 1 0 .01 0Z",
  scallop: scallop(20, 20, 16.4, 14, 1.5),
};
const PEARLS = Array.from({ length: 18 }, (_, index) =>
  polar(20, 20, 17, index * 20),
);
/** Onde fica o miolo: nem todo formato tem o centro no meio. */
const CENTER: Partial<Record<Shape, readonly [number, number, number]>> = {
  arch: [20, 21.5, 0.95],
  bottle: [20, 26.5, 0.72],
  diamond: [20, 20, 0.78],
  heart: [20, 18, 0.84],
  pearl: [20, 20, 0.86],
};

const MARKS: Record<Exclude<Mark, "monogram">, ReactNode> = {
  butterfly: (
    <path d="M19.5 19C18 13 12 9.5 9.5 12s1 8.5 6.5 9c-4 1-5 5-2.5 6.5s5.5-2 6-6.5ZM20.5 19c1.5-6 7.5-9.5 10-7s-1 8.5-6.5 9c4 1 5 5 2.5 6.5s-5.5-2-6-6.5Z" />
  ),
  check: (
    <path
      className="stamp-line"
      d="m12.5 20.5 5.2 5.2L28 14.5"
      strokeWidth="3.2"
    />
  ),
  crown: (
    <path d="m11 26-1.5-11 6 4.5L20 12l4.5 7.5 6-4.5L29 26ZM11 27.5h18V30H11Z" />
  ),
  drop: <path d="M20 9c5 6.5 7.5 10 7.5 13.5a7.5 7.5 0 0 1-15 0C12.5 19 15 15.5 20 9Z" />,
  flower: (
    <>
      {flower(20, 20, 6, 10.5, 32).map((path) => (
        <path d={path} key={path} />
      ))}
      <circle className="stamp-hole" cx="20" cy="20" r="1.9" />
    </>
  ),
  heart: <path d={HEART} transform="translate(8 8.5) scale(.6)" />,
  lash: (
    <>
      <path className="stamp-line" d="M9.5 16c4 8 17 8 21 0" strokeWidth="2.2" />
      <path
        className="stamp-line"
        d="m11 20-3 3.5M15.5 22.5 14 27M20 23.5v5M24.5 22.5 26 27M29 20l3 3.5"
        strokeWidth="1.9"
      />
    </>
  ),
  leaf: (
    <>
      <path d={petal(12.5, 28.5, 22, 27, -48)} />
      <path className="stamp-hole-line" d="M12.5 28.5 23 17" strokeWidth="1.2" />
    </>
  ),
  polish: (
    <path d="M17.5 9h5l.8 7h-6.6ZM15.5 17.5h9c2 0 3 1.3 3 3V28c0 1.7-1 3-3 3h-9c-2 0-3-1.3-3-3v-7.5c0-1.7 1-3 3-3Z" />
  ),
  scissors: (
    <>
      <path
        className="stamp-line"
        d="m13.5 10 9.5 14.5M26.5 10 17 24.5"
        strokeWidth="2.2"
      />
      <path
        className="stamp-line"
        d="M15 25a2.8 2.8 0 1 0 .01 0ZM25 25a2.8 2.8 0 1 0 .01 0Z"
        strokeWidth="1.9"
      />
    </>
  ),
  sparkle: (
    <>
      <path d={sparkle(19, 20.5, 10.5)} />
      <path d={sparkle(28.5, 12, 3.8)} />
    </>
  ),
  star: <path d={star(20, 20.8, 11.5, 5)} />,
};
const GIFT = (
  <path
    className="stamp-line"
    d="M11.5 18h17v3.5h-17ZM13 21.5h14V29H13ZM20 18v11M20 18c-6 0-6.5-7-2.5-6.5C19.5 12 20 15 20 18c0-3 .5-6 2.5-6.5C26.5 11 26 18 20 18Z"
    strokeWidth="1.7"
  />
);

function Outline({ shape }: { shape: Shape }) {
  return (
    <>
      <path className="stamp-shape" d={OUTLINES[shape]} />
      {shape === "pearl" &&
        PEARLS.map(([x, y]) => (
          <circle className="stamp-bead" cx={x} cy={y} key={`${x} ${y}`} r="1.3" />
        ))}
    </>
  );
}

export function Stamp({
  design,
  filled,
  initials,
  last,
  number,
}: {
  design: Pick<CardDesign, "stampEmpty" | "stampMark" | "stampShape">;
  filled: boolean;
  initials: string;
  /** O do prêmio, que é sempre um presente enquanto falta. */
  last: boolean;
  number: number;
}) {
  const { stampEmpty, stampMark, stampShape } = design;
  const [x, y, scale] = CENTER[stampShape] ?? [20, 20, 1];
  const text = (value: string) => (
    <text className="stamp-text" dominantBaseline="central" textAnchor="middle" x="20" y="20">
      {value}
    </text>
  );
  const mark =
    stampMark === "monogram" ? text(initials || "♥") : MARKS[stampMark];
  const inside = filled
    ? mark
    : last
      ? GIFT
      : stampEmpty === "number"
        ? text(String(number))
        : stampEmpty === "mark"
          ? mark
          : null;
  return (
    <svg className="stamp-art" viewBox="0 0 40 40">
      <Outline shape={stampShape} />
      {filled && (
        <path
          className="stamp-rim"
          d={OUTLINES[stampShape]}
          transform="translate(20 20) scale(.86) translate(-20 -20)"
        />
      )}
      <g
        className="stamp-mark"
        transform={`translate(${x} ${y}) scale(${scale}) translate(-20 -20)`}
      >
        {inside}
      </g>
    </svg>
  );
}
