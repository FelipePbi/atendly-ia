"use client";

import { type ReactNode, useId } from "react";

import { type AgendaEntry, minutesToTime, serviceNames } from "./occupancy";

/**
 * Os atendimentos que impedem um bloqueio: hora primeiro, depois quem e o quê.
 * Vale para o período, para o dia fechado e para mover um bloqueio; antes o
 * período só dizia "Time block overlaps an existing appointment." e o dia
 * fechado listava os nomes sem a hora (revisão de 2026-12-25).
 */
export function BlockConflict({
  children,
  className,
  entries,
  hint,
  title,
}: {
  children?: ReactNode;
  className?: string;
  /** `null` quando a leitura do que ocupa o horário falhou. */
  entries: AgendaEntry[] | null;
  /** O que a pessoa pode fazer a partir daqui. */
  hint: string;
  title: string;
}) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className={className ? `agenda-conflict ${className}` : "agenda-conflict"}
      role="alert"
    >
      <h3 id={titleId}>{title}</h3>
      {entries === null || entries.length === 0 ? (
        <p className="muted">
          Não foi possível mostrar qual atendimento ocupa o horário.
        </p>
      ) : (
        <ul className="agenda-conflict-list is-compact">
          {entries.map((entry) => (
            <li key={entry.key}>
              <span className="agenda-conflict-time">
                {minutesToTime(entry.startMinutes)}–
                {minutesToTime(entry.endMinutes)}
              </span>
              <span>
                <strong>
                  {entry.appointment?.customer?.name ??
                    "Cliente não identificado"}
                </strong>
                {entry.appointment
                  ? ` · ${serviceNames(entry.appointment)}`
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="muted">{hint}</p>
      {children}
    </section>
  );
}
