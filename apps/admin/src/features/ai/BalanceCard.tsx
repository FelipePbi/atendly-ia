"use client";

import type { AdminBalance } from "@avenly-ia/public-api-contract";
import { type FormEvent, useState } from "react";

import { informBalance } from "@/lib/api";
import { formText } from "@/lib/form";
import { formatDateTime, formatUsd } from "@/lib/format";
import { Badge } from "@/ui/Badge";
import { Dialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";
import { Section } from "@/ui/Page";

const OPENAI_BILLING =
  "https://platform.openai.com/settings/organization/billing/overview";

export function BalanceCard({
  balance,
  onChanged,
}: {
  balance: AdminBalance;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { estimatedUsd, reading } = balance;
  return (
    <Section
      action={
        estimatedUsd !== null && (
          <Badge
            label={balance.low ? "Acabando" : "Suficiente"}
            tone={balance.low ? "danger" : "success"}
          />
        )
      }
      hint="A OpenAI não informa o saldo. Estimamos pelo último valor que você digitou menos o que a IA gastou."
      title="Saldo estimado"
    >
      {estimatedUsd !== null && (
        <p className="adm-balance">{formatUsd(estimatedUsd)}</p>
      )}
      <p className="adm-stat-hint">{balanceHint(balance)}</p>
      <div className="adm-actions">
        <button
          className="btn btn-primary"
          onClick={() => setOpen(true)}
          type="button"
        >
          {reading ? "Atualizar saldo" : "Informar saldo"}
        </button>
        <a
          className="btn btn-tertiary"
          href={OPENAI_BILLING}
          rel="noreferrer"
          target="_blank"
        >
          Abrir painel da OpenAI <Icon name="external" />
        </a>
      </div>
      {open && (
        <BalanceDialog
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            onChanged();
          }}
        />
      )}
    </Section>
  );
}

export function balanceHint(balance: AdminBalance): string {
  const { daysLeft, reading, spentSinceUsd } = balance;
  if (!reading) return "Informe o saldo que aparece no painel da OpenAI.";
  if (spentSinceUsd === null) {
    return "O serviço de IA não respondeu, então não dá para estimar agora.";
  }
  const base = `Eram ${formatUsd(reading.amountUsd)} em ${formatDateTime(reading.readAt)}. ${spentSinceUsd > 0 ? `A IA gastou ${formatUsd(spentSinceUsd)} desde então.` : "A IA não gastou nada desde então."}`;
  if (daysLeft === null) return base;
  const days = Math.floor(daysLeft);
  const left =
    days > 365 ? "mais de um ano" : days === 1 ? "1 dia" : `${days} dias`;
  return `${base} No ritmo da última semana, dura ${left}.`;
}

/** "3,40", "3.40" e "US$ 1.234,56" viram número; o resto, nulo. */
export function parseUsd(text: string): number | null {
  const digits = text.replace(/[^\d.,]/gu, "");
  const decimal = Math.max(digits.lastIndexOf(","), digits.lastIndexOf("."));
  const cents = decimal >= 0 ? digits.length - decimal - 1 : 0;
  const normalized =
    decimal >= 0 && cents <= 2
      ? `${digits.slice(0, decimal).replace(/\D/gu, "")}.${digits.slice(decimal + 1)}`
      : digits.replace(/\D/gu, "");
  return /\d/u.test(normalized) ? Number(normalized) : null;
}

function BalanceDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = parseUsd(formText(event.currentTarget, "amount"));
    if (amount === null || amount > 100_000) {
      setError("Digite o valor em dólares, como 3,40.");
      return;
    }
    setBusy(true);
    try {
      await informBalance(amount);
      onSaved();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Não foi possível salvar.",
      );
      setBusy(false);
    }
  }
  return (
    <Dialog onClose={onClose} title="Saldo na OpenAI">
      <form
        className="adm-form"
        noValidate
        onSubmit={(event) => void submit(event)}
      >
        <label className={error ? "field field-error" : "field"}>
          <span className="label">
            Quanto aparece no painel agora, em dólares
          </span>
          <input
            autoComplete="off"
            className="input"
            inputMode="decimal"
            name="amount"
            placeholder="3,40"
          />
          {error && (
            <span className="field-help" role="alert">
              {error}
            </span>
          )}
        </label>
        <div className="adm-actions">
          <button className="btn btn-primary" disabled={busy} type="submit">
            Salvar saldo
          </button>
          <button className="btn btn-tertiary" onClick={onClose} type="button">
            Cancelar
          </button>
        </div>
      </form>
    </Dialog>
  );
}
