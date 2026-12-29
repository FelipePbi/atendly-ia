"use client";

import type { AdminPeriod } from "@avenly-ia/public-api-contract";
import clsx from "clsx";
import { useId, useState } from "react";

import { bucketLabel, formatCount } from "@/lib/format";

export interface ChartSeries<K extends string> {
  key: K;
  label: string;
}

/**
 * Barras empilhadas no tempo, em HTML e CSS como as do Faturamento. Cada barra
 * recebe foco e mostra todos os valores do ponto; a tabela traz os mesmos
 * números para quem não usa o mouse. A cor é da série, nunca da posição.
 */
export function Chart<K extends string>({
  axisFormat,
  bucket,
  empty,
  format = formatCount,
  points,
  series,
  title,
}: {
  axisFormat?: (value: number) => string;
  bucket: AdminPeriod["bucket"];
  empty: string;
  format?: (value: number) => string;
  points: ReadonlyArray<Record<K, number> & { bucket: string }>;
  series: ReadonlyArray<ChartSeries<K>>;
  title: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const tableId = useId();
  const total = (point: Record<K, number>) =>
    series.reduce((sum, item) => sum + point[item.key], 0);
  const max = Math.max(...points.map(total), 0);

  if (max === 0) return <p className="adm-empty">{empty}</p>;

  const top = niceCeiling(max);
  const selected = active === null ? null : points[active];
  // Rótulos no eixo: os que cabem, sempre com o último.
  const every = Math.ceil(points.length / 8);
  const last = points.length - 1;

  return (
    <div className="adm-chart">
      <button
        aria-controls={tableId}
        aria-expanded={table}
        className="adm-text-button adm-chart-toggle"
        onClick={() => setTable((value) => !value)}
        type="button"
      >
        {table ? "Ver gráfico" : "Ver tabela"}
      </button>
      {series.length > 1 && (
        <ul className="adm-legend">
          {series.map((item, index) => (
            <li key={item.key}>
              <span className={`adm-swatch is-${index + 1}`} />
              {item.label}
            </li>
          ))}
        </ul>
      )}
      <div id={tableId}>
        {table ? (
          <div className="adm-table-scroll">
            <table className="adm-table is-compact">
              <caption className="sr-only">{title}</caption>
              <thead>
                <tr>
                  <th scope="col">Quando</th>
                  {series.map((item) => (
                    <th className="is-number" key={item.key} scope="col">
                      {item.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {points.map((point) => (
                  <tr key={point.bucket}>
                    <th scope="row">
                      {bucketLabel(point.bucket, bucket, true)}
                    </th>
                    {series.map((item) => (
                      <td className="is-number" key={item.key}>
                        {format(point[item.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="adm-plot" onMouseLeave={() => setActive(null)}>
            <div aria-hidden="true" className="adm-axis">
              {[top, top / 2, 0].map((value) => (
                <span key={value}>{(axisFormat ?? format)(value)}</span>
              ))}
            </div>
            <div className="adm-plot-body">
              <div aria-label={title} className="adm-bars" role="group">
                {points.map((point, index) => (
                  <button
                    aria-label={pointLabel(point, series, bucket, format)}
                    className={clsx("adm-bar", active === index && "is-active")}
                    key={point.bucket}
                    onBlur={() => setActive(null)}
                    onClick={() => setActive(index)}
                    onFocus={() => setActive(index)}
                    onMouseEnter={() => setActive(index)}
                    type="button"
                  >
                    <span className="adm-bar-stack">
                      {series
                        .map((item, order) => ({ ...item, order }))
                        .filter((item) => point[item.key] > 0)
                        .reverse()
                        .map((item) => (
                          <span
                            className={`adm-bar-part is-${item.order + 1}`}
                            key={item.key}
                            style={{
                              height: `${(point[item.key] / top) * 100}%`,
                            }}
                          />
                        ))}
                    </span>
                  </button>
                ))}
              </div>
              <div aria-hidden="true" className="adm-ticks">
                {points.map((point, index) => (
                  <span
                    className={
                      (last - index) % (every * 2) === 0
                        ? undefined
                        : "is-extra"
                    }
                    key={point.bucket}
                  >
                    {(last - index) % every === 0
                      ? bucketLabel(point.bucket, bucket)
                      : ""}
                  </span>
                ))}
              </div>
              {selected && active !== null && (
                <div
                  aria-hidden="true"
                  className={clsx(
                    "adm-tooltip",
                    active > points.length / 2 && "is-left",
                  )}
                  style={{ left: `${((active + 0.5) / points.length) * 100}%` }}
                >
                  <span className="adm-tooltip-title">
                    {bucketLabel(selected.bucket, bucket, true)}
                  </span>
                  {series.map((item, index) => (
                    <span className="adm-tooltip-row" key={item.key}>
                      <span className={`adm-key is-${index + 1}`} />
                      <strong>{format(selected[item.key])}</strong>
                      <span>{item.label}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function pointLabel<K extends string>(
  point: Record<K, number> & { bucket: string },
  series: ReadonlyArray<ChartSeries<K>>,
  bucket: AdminPeriod["bucket"],
  format: (value: number) => string,
): string {
  return [
    bucketLabel(point.bucket, bucket, true),
    ...series.map((item) => `${item.label}: ${format(point[item.key])}`),
  ].join(", ");
}

/** O teto do eixo: 1, 2, 5 ou 10 vezes uma potência de dez, e par se inteiro. */
export function niceCeiling(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((item) => item * power >= value) ?? 10;
  const top = step * power;
  // Com teto 1 ou 5, a metade seria "0,5 mensagem".
  return Number.isInteger(value) && top % 2 !== 0 ? top + 1 : top;
}

/** Barras deitadas: comparar poucas coisas com nome longo. */
export function Ranking({
  empty,
  format = formatCount,
  items,
}: {
  empty: string;
  format?: (value: number) => string;
  items: ReadonlyArray<{
    key: string;
    label: React.ReactNode;
    value: number;
    /** Ao lado do número, para comparar sem outra linha. */
    aside?: string;
    detail?: string;
  }>;
}) {
  const max = Math.max(...items.map((item) => item.value), 0);
  if (items.length === 0) return <p className="adm-empty">{empty}</p>;
  return (
    <ul className="adm-ranking">
      {items.map((item) => (
        <li key={item.key}>
          <div className="adm-ranking-head">
            <span>{item.label}</span>
            <strong>
              {format(item.value)}
              {item.aside && (
                <span className="adm-stat-hint">{item.aside}</span>
              )}
            </strong>
          </div>
          <span aria-hidden="true" className="adm-ranking-track">
            <span
              style={{ width: `${max > 0 ? (item.value / max) * 100 : 0}%` }}
            />
          </span>
          {item.detail && <span className="adm-stat-hint">{item.detail}</span>}
        </li>
      ))}
    </ul>
  );
}
