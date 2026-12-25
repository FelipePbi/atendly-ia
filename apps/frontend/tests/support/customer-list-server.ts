import { screen, waitFor } from "@testing-library/react";
import { expect } from "vitest";

import type { CustomerListQuery } from "@/data";
import { searchText } from "@/shared/searchText";

type ListResult = {
  items: Array<{ name: string | null; phone: string | null }>;
};

/**
 * A busca de Clientes saiu do navegador e foi para o servidor: o dobro de
 * `customers.list` que devolve a lista inteira passa por aqui para filtrar
 * `q` como o Scheduling filtra — trecho do nome sem diferenciar caixa nem
 * acento ou, sem letra, trecho dos dígitos do telefone. A paginação continua por conta
 * de cada teste.
 */
export async function asServerSearch<T extends ListResult>(
  result: T | Promise<T>,
  query?: CustomerListQuery,
): Promise<T> {
  const resolved = await result;
  const search = searchText(query?.q ?? "");
  if (!search || !resolved) return resolved;
  const digits = /\p{L}/u.test(search) ? "" : search.replace(/\D/gu, "");
  return {
    ...resolved,
    items: resolved.items.filter(
      (item) =>
        searchText(item.name ?? "").includes(search) ||
        (digits !== "" &&
          (item.phone ?? "").replace(/\D/gu, "").includes(digits)),
    ),
  };
}

/** Espera a busca digitada voltar do servidor (o esqueleto "Buscando clientes" sai). */
export async function waitForSearch(): Promise<void> {
  await waitFor(() =>
    expect(screen.queryByText("Buscando clientes")).not.toBeInTheDocument(),
  );
}
