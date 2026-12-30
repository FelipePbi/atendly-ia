"use client";

import { type FormEvent, useState } from "react";

import type { ReferrerChoice } from "@/data";
import {
  CustomerSearch,
  type PickedCustomer,
} from "@/features/charges/CustomerSearch";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";

import { referralError } from "./referralCopy";

/**
 * Escolher uma cliente para um dos lados da indicação. Para dizer quem indicou,
 * o código que a amiga trouxe resolve sem buscar.
 */
export function PickPersonDialog({
  hint,
  onClose,
  onPick,
  title,
  action = "Anotar indicação",
  withCode = false,
}: {
  action?: string;
  hint?: string;
  onClose: () => void;
  /** Grava; o que ela lança vira a mensagem de erro daqui. */
  onPick: (choice: ReferrerChoice) => Promise<void>;
  title: string;
  withCode?: boolean;
}) {
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    const said = code.trim();
    if (!customer && !said) {
      setError(
        withCode
          ? "Digite o código ou escolha uma cliente da lista."
          : "Escolha uma cliente da lista.",
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onPick(
        customer ? { referrerId: customer.id } : { referrerCode: said },
      );
    } catch (caught) {
      setError(referralError(caught, "Não foi possível anotar. Tente de novo."));
      setBusy(false);
    }
  }

  return (
    <Dialog onClose={() => !busy && onClose()} open title={title}>
      <form className="charge-form" onSubmit={(event) => void save(event)}>
        {hint && <p>{hint}</p>}
        {withCode && !customer && (
          <label className="field">
            <span className="label">Código de quem indicou</span>
            <input
              autoCapitalize="characters"
              autoComplete="off"
              className="input"
              maxLength={40}
              onChange={(event) => {
                setError(null);
                setCode(event.target.value);
              }}
              placeholder="Ex.: MARIA4821"
              value={code}
            />
            <span className="field-help">
              Sem o código, busque pelo nome aqui embaixo.
            </span>
          </label>
        )}
        <CustomerSearch
          onChange={(next) => {
            setError(null);
            setCustomer(next);
          }}
          selected={customer}
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button
            disabled={busy}
            onClick={onClose}
            type="button"
            variant="secondary"
          >
            Cancelar
          </Button>
          <Button loading={busy} type="submit">
            {action}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
