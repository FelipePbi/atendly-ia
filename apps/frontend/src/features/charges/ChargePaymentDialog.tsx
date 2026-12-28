"use client";

import { type FormEvent, useState } from "react";

import type { Charge } from "@/data";
import { formatMoney } from "@/features/revenue/revenueFormat";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Button } from "@/shared/ui/Button";
import { CurrencyInput } from "@/shared/ui/CurrencyInput";
import { Dialog } from "@/shared/ui/Dialog";

import { chargeError, chargeName } from "./chargeFormat";

/** "Recebi": tudo, já preenchido, ou só uma parte. */
export function ChargePaymentDialog({
  charge,
  onClose,
  onPaid,
}: {
  charge: Charge;
  onClose: () => void;
  onPaid: (charge: Charge) => void;
}) {
  const remaining = Math.round(charge.remaining * 100);
  const [cents, setCents] = useState<number | null>(remaining);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const left = cents === null ? null : remaining - cents;

  async function save(event: FormEvent) {
    event.preventDefault();
    // Pelo portal, o envio subiria até o formulário da tela que abriu a janela.
    event.stopPropagation();
    if (!cents) {
      setError("Informe quanto ela pagou.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onPaid(await getProductServices().charges.pay(charge.id, cents / 100));
    } catch (caught) {
      setError(chargeError(caught, "Não foi possível salvar. Tente de novo."));
      setBusy(false);
    }
  }

  return (
    <Dialog
      eyebrow={chargeName(charge)}
      onClose={onClose}
      open
      title="Recebi o pagamento"
    >
      <form className="charge-form" onSubmit={(event) => void save(event)}>
        <label className="field">
          <span className="label">Quanto ela pagou</span>
          <CurrencyInput className="input" defaultValueCents={remaining} onValueChange={setCents} />
          <span aria-live="polite" className="field-help">
            {left === null || left === 0
              ? "Quita a cobrança."
              : left > 0
                ? `Continua devendo ${formatMoney(left / 100)}.`
                : `É mais do que falta: ${formatMoney(charge.remaining)}.`}
          </span>
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button disabled={busy} onClick={onClose} type="button" variant="secondary">
            Cancelar
          </Button>
          <Button
            disabled={!cents || (left ?? 0) < 0}
            loading={busy}
            type="submit"
          >
            Confirmar
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
