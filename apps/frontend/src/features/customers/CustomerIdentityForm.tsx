"use client";

import { type FormEvent, useState } from "react";

import { BffHttpError, type Customer } from "@/data";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Field } from "@/shared/ui/Field";

import {
  phoneFieldValue,
  readPhoneField,
  storedPhoneFieldValue,
} from "./phoneField";

type CustomerIdentityFormProps = {
  customer: Pick<Customer, "id" | "name" | "phone">;
  onCancel: () => void;
  onSaved: (updated: Customer) => void;
};

/**
 * "Editar dados" com as regras do cadastro novo (revisão de 2026-12-25): a
 * mesma máscara, o motivo quando não dá para salvar e o aviso de que o número
 * já é de outra cliente, que continua permitido (D-005).
 */
export function CustomerIdentityForm({
  customer,
  onCancel,
  onSaved,
}: CustomerIdentityFormProps) {
  const [stored] = useState(() => storedPhoneFieldValue(customer.phone));
  const [phoneInput, setPhoneInput] = useState(stored);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  /** De quem mais é o número digitado; salvar de novo confirma. */
  const [shared, setShared] = useState<string | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("name");
    const name = typeof value === "string" ? value.trim() : "";
    // Telefone que ninguém mexeu não vai no pedido: um número antigo, de outro
    // formato, não impede de corrigir o nome.
    const phoneChanged = phoneInput !== stored;
    const { error, phone } = phoneChanged
      ? readPhoneField(phoneInput)
      : { error: null, phone: stored };
    setMessage(null);
    if (error) {
      setMessage(error);
      return;
    }
    if (!name && !phone) {
      setMessage("Informe ao menos o nome ou o telefone do cliente.");
      return;
    }
    setBusy(true);
    try {
      if (phoneChanged && phone && !shared) {
        const found =
          await getProductServices().customers.listCandidatesByPhone(phone);
        const others = found.items.filter((item) => item.id !== customer.id);
        if (others.length > 0) {
          setShared(
            others
              .map((item) => item.name?.trim() || "um cadastro sem nome")
              .join(", "),
          );
          return;
        }
      }
      onSaved(
        await getProductServices().customers.update(customer.id, {
          name: name || null,
          ...(phoneChanged ? { phone: phone || null } : {}),
        }),
      );
    } catch (caught: unknown) {
      setMessage(saveError(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="customer-form-card" onSubmit={(event) => void save(event)}>
      <div className="customer-form-grid">
        <Field
          autoComplete="name"
          defaultValue={customer.name ?? ""}
          help="Use o nome que ajuda você a reconhecer este cliente."
          label="Nome"
          maxLength={200}
          name="name"
        />
        <Field
          autoComplete="tel"
          help="Com o telefone, a IA reconhece a pessoa no WhatsApp. Pode ficar em branco."
          inputMode="tel"
          label="Telefone"
          maxLength={32}
          name="phone"
          onChange={(event) => {
            setPhoneInput(phoneFieldValue(event.target.value));
            setShared(null);
          }}
          type="tel"
          value={phoneInput}
        />
      </div>
      {shared && (
        <p className="customer-shared-phone" role="alert">
          Este número já está em: {shared}. Se é o telefone das duas pessoas,
          pode salvar assim.
        </p>
      )}
      {message && (
        <div className="customer-inline-error" role="alert">
          {message}
        </div>
      )}
      <div className="customer-form-footer">
        <button
          className="btn btn-secondary"
          disabled={busy}
          onClick={onCancel}
          type="button"
        >
          Cancelar
        </button>
        <button className="btn btn-primary" disabled={busy} type="submit">
          {busy
            ? "Salvando..."
            : shared
              ? "Salvar mesmo assim"
              : "Salvar alterações"}
        </button>
      </div>
    </form>
  );
}

function saveError(error: unknown): string {
  if (!(error instanceof BffHttpError))
    return "Não foi possível salvar as alterações.";
  const message =
    error.code === "NETWORK_ERROR"
      ? "Não foi possível acessar a Avenly. Confira sua conexão."
      : "Não foi possível salvar as alterações.";
  return `${message} Referência: ${error.requestId}`;
}
