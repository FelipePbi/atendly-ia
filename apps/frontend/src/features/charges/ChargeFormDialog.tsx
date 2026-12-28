"use client";

import { type FormEvent, useState } from "react";

import type { Charge } from "@/data";
import { isoDate } from "@/features/agenda/occupancy";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Button } from "@/shared/ui/Button";
import { CurrencyInput } from "@/shared/ui/CurrencyInput";
import { Dialog } from "@/shared/ui/Dialog";
import { DateField } from "@/shared/ui/pickers/PickerFields";

import { chargeError, chargeName } from "./chargeFormat";
import { CustomerSearch, type PickedCustomer } from "./CustomerSearch";

/**
 * Anotar ou ajustar uma dívida (D-244): quanto falta, até quando ela prometeu
 * e uma observação. Vinda do atendimento, a cliente já está dita; aberta pela
 * tela de Cobranças, escolhe-se quem é.
 */
export function ChargeFormDialog({
  appointment,
  charge,
  onClose,
  onSaved,
}: {
  appointment?: { customerName: string; id: string; total: number | null };
  charge?: Charge;
  onClose: () => void;
  onSaved: (charge: Charge) => void;
}) {
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const suggested = charge?.amount ?? appointment?.total ?? null;
  const [cents, setCents] = useState<number | null>(
    suggested === null ? null : Math.round(suggested * 100),
  );
  const [dueDate, setDueDate] = useState(charge?.dueDate ?? "");
  const [note, setNote] = useState(charge?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picking = !charge && !appointment;
  const name = charge
    ? chargeName(charge)
    : (appointment?.customerName ?? customer?.name);

  async function save(event: FormEvent) {
    event.preventDefault();
    // Pelo portal, o envio subiria até o formulário da tela que abriu a janela.
    event.stopPropagation();
    if (picking && !customer) {
      setError("Escolha quem ficou devendo.");
      return;
    }
    if (!cents) {
      setError("Informe quanto ela ficou devendo.");
      return;
    }
    setBusy(true);
    setError(null);
    const values = {
      amount: cents / 100,
      dueDate: dueDate || null,
      note: note.trim() || null,
    };
    try {
      const { charges } = getProductServices();
      onSaved(
        charge
          ? await charges.update(charge.id, values)
          : await charges.create({
              ...values,
              ...(appointment
                ? { appointmentId: appointment.id }
                : { customerId: customer?.id }),
            }),
      );
    } catch (caught) {
      setError(chargeError(caught, "Não foi possível salvar. Tente de novo."));
      setBusy(false);
    }
  }

  return (
    <Dialog
      eyebrow={picking ? undefined : name}
      onClose={onClose}
      open
      title={charge ? "Editar cobrança" : "Ficou devendo"}
    >
      <form className="charge-form" onSubmit={(event) => void save(event)}>
        {picking && (
          <CustomerSearch onChange={setCustomer} selected={customer} />
        )}
        <label className="field">
          <span className="label">Quanto falta pagar</span>
          <CurrencyInput
            className="input"
            defaultValueCents={cents}
            onValueChange={setCents}
            placeholder="R$ 0,00"
          />
          <span className="field-help">
            {charge && charge.paidAmount > 0
              ? "O valor inteiro da cobrança, contando o que ela já pagou."
              : "Se ela pagou uma parte, coloque só o resto."}
          </span>
        </label>
        <label className="field">
          <span className="label">Prometeu pagar até (opcional)</span>
          <DateField
            className="input"
            min={charge ? undefined : isoDate(new Date())}
            onValueChange={setDueDate}
            value={dueDate}
          />
        </label>
        <label className="field">
          <span className="label">Observação (opcional)</span>
          <input
            className="input"
            maxLength={500}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Ex.: vai passar no pix"
            value={note}
          />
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
          <Button loading={busy} type="submit">
            Salvar
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
