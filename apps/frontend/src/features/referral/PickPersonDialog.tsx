"use client";

import { type FormEvent, useState } from "react";

import {
  CustomerSearch,
  type PickedCustomer,
} from "@/features/charges/CustomerSearch";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";

import { referralError } from "./referralCopy";

/** Escolher uma cliente para um dos lados da indicação. */
export function PickPersonDialog({
  hint,
  onClose,
  onPick,
  title,
}: {
  hint?: string;
  onClose: () => void;
  /** Grava; o que ela lança vira a mensagem de erro daqui. */
  onPick: (customer: PickedCustomer) => Promise<void>;
  title: string;
}) {
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!customer) {
      setError("Escolha uma cliente da lista.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onPick(customer);
    } catch (caught) {
      setError(referralError(caught, "Não foi possível anotar. Tente de novo."));
      setBusy(false);
    }
  }

  return (
    <Dialog onClose={() => !busy && onClose()} open title={title}>
      <form className="charge-form" onSubmit={(event) => void save(event)}>
        {hint && <p>{hint}</p>}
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
            Anotar indicação
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
