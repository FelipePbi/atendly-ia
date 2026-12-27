"use client";

import type { ReactNode } from "react";

import { useDeferredLoading } from "@/shared/motion/useDeferredLoading";

import { BrandLoader } from "./Brand";

/**
 * O carregamento de uma parte da tela (D-235): o "A" da marca, no tamanho do
 * lugar, e só se a leitura passar de ~150 ms. Tela inteira usa o mesmo símbolo
 * pelo `BrandLoader inline`; botão usa o anel de `Button loading`. Não há
 * outro: mudar aqui muda em todo lugar.
 */
export function Loading({ label }: { label: string }) {
  const shown = useDeferredLoading(true);
  if (shown) return <BrandLoader compact inline label={label} />;
  return (
    <p aria-busy="true" className="sr-only" role="status">
      {label}
    </p>
  );
}

/** O fim de uma lista longa: o texto fica no lugar e o anel entra ao lado. */
export function LoadMoreButton({
  children,
  className = "btn btn-secondary",
  loading,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  loading: boolean;
  onClick: () => void;
}) {
  return (
    <button
      aria-busy={loading || undefined}
      className={className}
      disabled={loading}
      onClick={onClick}
      type="button"
    >
      {loading && <span aria-hidden="true" className="spinner" />}
      {loading ? "Carregando…" : children}
    </button>
  );
}
