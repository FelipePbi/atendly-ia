"use client";

import type { ReactNode } from "react";

import { missingCopy } from "@/lib/copy";
import { formatClock } from "@/lib/format";
import type { Live } from "@/lib/useLive";

import { Loading } from "./Brand";
import { Icon } from "./Icon";
import { PeriodFilter } from "./PeriodFilter";

/**
 * Moldura de toda tela: título, filtro de período em uma linha, a hora da
 * leitura e o conteúdo. Trocar o período apaga de leve o que está na tela até o
 * novo chegar, sem piscar.
 */
export function Page<T>({
  back,
  children,
  filters,
  live,
  period = true,
  readAt,
  subtitle,
  title,
}: {
  back?: ReactNode;
  children: (data: T) => ReactNode;
  filters?: ReactNode;
  live: Live<T>;
  /** `false` na tela que só mostra o agora. */
  period?: boolean;
  readAt: (data: T) => string;
  subtitle: string;
  title: string;
}) {
  const { data, error, pending, refresh } = live;
  const missing = (data as { missing?: string[] } | null)?.missing ?? [];
  return (
    <div className="page adm-page">
      {back}
      <header className="page-header adm-page-header">
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        <div className="adm-live">
          <span
            aria-hidden="true"
            className={error ? "adm-live-dot is-off" : "adm-live-dot"}
          />
          <span>
            {data ? `Atualizado às ${formatClock(readAt(data))}` : "Lendo…"}
          </span>
          <button
            aria-label="Atualizar agora"
            className="icon-btn"
            onClick={refresh}
            type="button"
          >
            <Icon name="refresh" />
          </button>
        </div>
      </header>
      {(period || filters) && (
        <div className="adm-filters">
          {period && <PeriodFilter />}
          {filters}
        </div>
      )}
      {error && (
        <div className="alert alert-error" role="alert">
          <Icon name="alert" />
          <div>
            <p className="alert-title">
              {data ? "A atualização falhou" : "Não foi possível carregar"}
            </p>
            <p className="alert-text">
              {error}
              {data ? " A tela mostra a última leitura." : ""}
            </p>
          </div>
          <button className="btn btn-secondary" onClick={refresh} type="button">
            Tentar de novo
          </button>
        </div>
      )}
      {missing.length > 0 && (
        <div className="alert alert-error" role="alert">
          <Icon name="alert" />
          <p className="alert-text">{missingCopy(missing)}</p>
        </div>
      )}
      {data ? (
        <div
          aria-busy={pending || undefined}
          className={pending ? "adm-content is-pending" : "adm-content"}
        >
          {children(data)}
        </div>
      ) : (
        !error && <Loading label={`Carregando ${title}`} />
      )}
    </div>
  );
}

export function Section({
  action,
  children,
  hint,
  title,
  wide,
}: {
  action?: ReactNode;
  children: ReactNode;
  hint?: string;
  title: string;
  wide?: boolean;
}) {
  return (
    <section
      aria-label={title}
      className={wide ? "card adm-card is-wide" : "card adm-card"}
    >
      <header className="adm-card-head">
        <div>
          <h2>{title}</h2>
          {hint && <p>{hint}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="adm-empty">{children}</p>;
}
