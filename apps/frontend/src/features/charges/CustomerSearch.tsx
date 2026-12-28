"use client";

import { useEffect, useState } from "react";

import type { Customer } from "@/data";
import { displayPhone } from "@/shared/phone";
import { getProductServices } from "@/shared/runtime/ProductRuntime";

export type PickedCustomer = { id: string; name: string };

const DEBOUNCE_MS = 250;
const SHOWN = 5;

/** Escolhe uma cliente já cadastrada, com a busca no servidor. */
export function CustomerSearch({
  onChange,
  selected,
}: {
  onChange: (customer: PickedCustomer | null) => void;
  selected: PickedCustomer | null;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; items: Customer[] }>({
    items: [],
    query: "",
  });
  const wanted = query.trim();

  useEffect(() => {
    if (!wanted || selected) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      getProductServices()
        .customers.list({ limit: SHOWN, q: wanted }, controller.signal)
        .then((list) => {
          if (!controller.signal.aborted)
            setFound({ items: list.items, query: wanted });
        })
        .catch(() => undefined);
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [wanted, selected]);

  if (selected) {
    return (
      <div className="field">
        <span className="label">Cliente</span>
        <p className="charge-picked">
          <strong>{selected.name}</strong>
          <button onClick={() => onChange(null)} type="button">
            Trocar
          </button>
        </p>
      </div>
    );
  }
  return (
    <div className="field">
      <label className="label" htmlFor="charge-customer">
        Cliente
      </label>
      <input
        autoComplete="off"
        className="input"
        id="charge-customer"
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar por nome ou telefone"
        value={query}
      />
      {wanted && found.query === wanted && (
        <ul className="agenda-new-options">
          {found.items.length === 0 && (
            <li className="field-help" role="status">
              Nenhuma cliente com esse nome.
            </li>
          )}
          {found.items.map((item) => {
            const phone = item.phone ? displayPhone(item.phone, "") : "";
            const name = item.name ?? (phone || "Cliente sem nome");
            return (
              <li key={item.id}>
                <button
                  className="agenda-new-option"
                  onClick={() => onChange({ id: item.id, name })}
                  type="button"
                >
                  <span>{name}</span>
                  {item.name && phone && <small>{phone}</small>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
