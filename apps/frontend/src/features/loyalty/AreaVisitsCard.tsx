"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { CustomerAreaVisits, RecentAreaVisits } from "@/data";
import { Icon } from "@/shared/icons/Icon";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { recall, remember } from "@/shared/runtime/sessionMemory";

import { openedLabel, visitDetail } from "./areaVisitCopy";
import { customerName, plural } from "./loyaltyCopy";

const MEMORY_KEY = "loyalty:area-visits";
const SHOWN = 5;

/**
 * Quem abriu a própria página (D-260). Falha não mostra erro nem lista vazia,
 * que diria que ninguém abriu.
 */
export function AreaVisitsCard({ reload }: { reload: number }) {
  const [data, setData] = useState<RecentAreaVisits | null>(
    () => recall<RecentAreaVisits>(MEMORY_KEY) ?? null,
  );
  const [all, setAll] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve()
      .then(() => getProductServices().loyalty.areaVisits(controller.signal))
      .then((next) => {
        if (controller.signal.aborted) return;
        remember(MEMORY_KEY, next);
        setData(next);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [reload]);
  if (!data) return null;
  const { customers, days, total } = data;
  return (
    <section
      aria-labelledby="loyalty-area-visits"
      className="return-card loyalty-wide"
    >
      <div>
        <h2 className="return-card-title" id="loyalty-area-visits">
          Quem abriu a página
        </h2>
        <p className="return-card-note">
          {total === 0
            ? `Nenhuma cliente abriu a página dela nos últimos ${days} dias.`
            : `${plural(total, "cliente", "clientes")} nos últimos ${days} dias. Aqui, o último acesso de cada uma.`}
        </p>
      </div>
      {customers.length > 0 && (
        <ul className="loyalty-list">
          {(all ? customers : customers.slice(0, SHOWN)).map((row) => (
            <li key={row.customerId}>
              <Link
                href={`/clientes/detalhes?id=${encodeURIComponent(row.customerId)}&voltar=${encodeURIComponent("/fidelidade")}`}
              >
                <span className="loyalty-copy">
                  <strong>{customerName(row.customerName)}</strong>
                  <span>
                    {visitDetail(row.last)}
                    {row.visits > 1 && ` · ${row.visits} acessos`}
                  </span>
                </span>
                <span className="loyalty-when">
                  {openedLabel(row.last.openedAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {!all && customers.length > SHOWN && (
        <button
          className="return-link-button"
          onClick={() => setAll(true)}
          type="button"
        >
          Ver todas ({customers.length})
        </button>
      )}
    </section>
  );
}

/** Os acessos de uma cliente, no perfil dela. */
export function CustomerAreaVisitsBlock({
  customerId,
}: {
  customerId: string;
}) {
  const [loaded, setLoaded] = useState<{
    customerId: string;
    data: CustomerAreaVisits;
  } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve()
      .then(() =>
        getProductServices().loyalty.customerAreaVisits(
          customerId,
          controller.signal,
        ),
      )
      .then((data) => {
        if (!controller.signal.aborted) setLoaded({ customerId, data });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [customerId]);
  if (loaded?.customerId !== customerId) return null;
  const { total, visits } = loaded.data;
  const [last] = visits;
  if (!last) {
    return (
      <p className="return-profile-meta">Ela ainda não abriu a página dela.</p>
    );
  }
  return (
    <>
      <p className="return-profile-meta">
        Abriu a página dela {openedLabel(last.openedAt)}. {visitDetail(last)}.
      </p>
      {total > 1 && (
        <details className="loyalty-adjust">
          <summary>
            Acessos à página ({total}) <Icon name="chevron-down" />
          </summary>
          <ul className="loyalty-area-visits">
            {visits.map((visit) => (
              <li key={visit.openedAt}>
                <strong>{openedLabel(visit.openedAt)}</strong>
                <span>{visitDetail(visit)}</span>
              </li>
            ))}
          </ul>
          {total > visits.length && (
            <p className="return-profile-meta">
              Os {visits.length} mais recentes.
            </p>
          )}
        </details>
      )}
    </>
  );
}
