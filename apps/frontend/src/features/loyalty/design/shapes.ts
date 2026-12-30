/**
 * Geometria dos desenhos do cartão (D-254), em caminhos SVG. Tudo é calculado
 * uma vez, com semente fixa: o cartão sai igual no servidor, na prévia e no
 * celular da cliente.
 */
const round = (value: number) => Math.round(value * 100) / 100;

export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

export function polar(
  cx: number,
  cy: number,
  radius: number,
  degrees: number,
): [number, number] {
  const angle = (degrees * Math.PI) / 180;
  return [
    round(cx + radius * Math.cos(angle)),
    round(cy + radius * Math.sin(angle)),
  ];
}

/** Borda ondulada, como a de um selo de cera. */
export function scallop(
  cx: number,
  cy: number,
  radius: number,
  waves: number,
  depth: number,
): string {
  const points = Array.from({ length: waves * 2 }, (_, index) =>
    polar(
      cx,
      cy,
      index % 2 ? radius - depth : radius + depth,
      (index * 180) / waves - 90,
    ),
  );
  const middle = (from: number[], to: number[]) =>
    `${round((from[0] + to[0]) / 2)} ${round((from[1] + to[1]) / 2)}`;
  const last = points[points.length - 1];
  return `M${middle(last, points[0])}${points
    .map(
      (point, index) =>
        `Q${point[0]} ${point[1]} ${middle(point, points[(index + 1) % points.length])}`,
    )
    .join("")}Z`;
}

/** Uma pétala que sai do centro na direção dada. */
export function petal(
  cx: number,
  cy: number,
  length: number,
  width: number,
  degrees: number,
): string {
  const [tx, ty] = polar(cx, cy, length, degrees);
  const [ax, ay] = polar(cx, cy, length * 0.62, degrees - width);
  const [bx, by] = polar(cx, cy, length * 0.62, degrees + width);
  return `M${cx} ${cy}Q${ax} ${ay} ${tx} ${ty}Q${bx} ${by} ${cx} ${cy}Z`;
}

/** Pétala redonda, de flor aberta. */
export function roundPetal(
  cx: number,
  cy: number,
  length: number,
  width: number,
  degrees: number,
): string {
  const [ax, ay] = polar(cx, cy, length * 1.12, degrees - width);
  const [bx, by] = polar(cx, cy, length * 1.12, degrees + width);
  return `M${cx} ${cy}C${ax} ${ay} ${bx} ${by} ${cx} ${cy}Z`;
}

export function flower(
  cx: number,
  cy: number,
  petals: number,
  length: number,
  width: number,
  turn = -90,
): string[] {
  return Array.from({ length: petals }, (_, index) =>
    roundPetal(cx, cy, length, width, turn + (index * 360) / petals),
  );
}

/** Brilho de quatro pontas. */
export function sparkle(cx: number, cy: number, size: number): string {
  const inner = size * 0.16;
  return `M${cx} ${round(cy - size)}Q${round(cx + inner)} ${round(cy - inner)} ${round(cx + size)} ${cy}Q${round(cx + inner)} ${round(cy + inner)} ${cx} ${round(cy + size)}Q${round(cx - inner)} ${round(cy + inner)} ${round(cx - size)} ${cy}Q${round(cx - inner)} ${round(cy - inner)} ${cx} ${round(cy - size)}Z`;
}

export function star(
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  points = 5,
): string {
  return `M${Array.from({ length: points * 2 }, (_, index) =>
    polar(cx, cy, index % 2 ? inner : outer, (index * 180) / points - 90).join(
      " ",
    ),
  ).join("L")}Z`;
}

/** Linha ondulada de ponta a ponta. */
export function wave(
  y: number,
  width: number,
  height: number,
  phase: number,
  length: number,
): string {
  const steps = 24;
  const points = Array.from({ length: steps + 1 }, (_, index) => {
    const x = (width / steps) * index;
    return [
      round(x),
      round(
        y +
          Math.sin(x / length + phase) * height +
          Math.sin(x / (length * 2.3) + phase * 1.7) * height * 0.7,
      ),
    ];
  });
  return `M${points.map((point) => point.join(" ")).join("L")}`;
}
