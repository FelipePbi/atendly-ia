import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";

import { formatPercent } from "@/lib/format";

/**
 * Número em destaque com a comparação ao período anterior. Subir nem sempre é
 * bom: no custo, a alta é o que pede atenção (`goodWhen="down"`).
 */
export function Stat({
  goodWhen = "up",
  hint,
  href,
  label,
  previous,
  text,
  value,
}: {
  goodWhen?: "up" | "down" | "none";
  hint?: ReactNode;
  href?: string;
  label: string;
  previous?: number;
  text: string;
  value?: number;
}) {
  const body = (
    <>
      <span className="adm-stat-label">{label}</span>
      <strong className="adm-stat-value">{text}</strong>
      {value !== undefined && previous !== undefined && (
        <Change goodWhen={goodWhen} previous={previous} value={value} />
      )}
      {hint && <span className="adm-stat-hint">{hint}</span>}
    </>
  );
  return href ? (
    <Link className="card adm-stat is-link" href={href}>
      {body}
    </Link>
  ) : (
    <div className="card adm-stat">{body}</div>
  );
}

function Change({
  goodWhen,
  previous,
  value,
}: {
  goodWhen: "up" | "down" | "none";
  previous: number;
  value: number;
}) {
  if (previous === 0) {
    return (
      <span className="adm-stat-hint">
        {value === 0 ? "igual ao período anterior" : "nada no período anterior"}
      </span>
    );
  }
  const change = (value - previous) / previous;
  if (Math.abs(change) < 0.005) {
    return <span className="adm-stat-hint">igual ao período anterior</span>;
  }
  // "1.700% a mais" não diz nada a ninguém.
  if (change >= 9) {
    return (
      <span className="adm-stat-change">
        Mais de {Math.floor(value / previous) >= 100 ? 100 : 10} vezes o período
        anterior
      </span>
    );
  }
  const up = change > 0;
  const good = goodWhen === "none" ? null : up === (goodWhen === "up");
  return (
    <span
      className={clsx(
        "adm-stat-change",
        good === true && "is-good",
        good === false && "is-bad",
      )}
    >
      <span aria-hidden="true">{up ? "▲" : "▼"}</span>{" "}
      {formatPercent(Math.abs(change), 0)}{" "}
      <span className="adm-stat-hint">
        {up ? "a mais" : "a menos"} que no período anterior
      </span>
    </span>
  );
}
