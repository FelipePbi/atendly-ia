"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { Charge, ChargeList } from "@/data";
import { formatMoney } from "@/features/revenue/revenueFormat";
import { Icon } from "@/shared/icons/Icon";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { useLiveRefresh } from "@/shared/runtime/useLiveRefresh";
import { Button } from "@/shared/ui/Button";

import {
  chargeName,
  chargeOrigin,
  dueLabel,
  dueState,
  totalRemaining,
} from "./chargeFormat";
import { ChargeFormDialog } from "./ChargeFormDialog";
import { ChargePaymentDialog } from "./ChargePaymentDialog";

type Query = { appointmentId?: string; customerId?: string };

/**
 * As cobranças em aberto de um recorte. Falha não mostra erro: a dívida é um
 * lembrete ao lado de outra tarefa, e nunca trava essa tarefa.
 */
function useOpenCharges({ appointmentId, customerId }: Query, enabled = true) {
  const key = `${appointmentId ?? ""}|${customerId ?? ""}`;
  const [state, setState] = useState<{ key: string; list: ChargeList } | null>(
    null,
  );
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload((value) => value + 1), []);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    Promise.resolve()
      .then(() =>
        getProductServices().charges.list(
          { appointmentId, customerId },
          controller.signal,
        ),
      )
      .then((list) => {
        if (!controller.signal.aborted) setState({ key, list });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [appointmentId, customerId, enabled, key, reload]);
  return { list: state?.key === key ? state.list : null, refresh };
}

/**
 * "Ana tem R$ 80,00 em aberto": no perfil dela e ao escolhê-la num novo
 * agendamento, para acertar antes de marcar de novo.
 */
export function CustomerChargeNotice({
  customerId,
  linked = false,
  name,
}: {
  customerId: string;
  /** Mostra "Ver cobrança"; sair do agendamento no meio perderia o que se digitou. */
  linked?: boolean;
  name: string;
}) {
  const { list, refresh } = useOpenCharges({ customerId });
  const [paying, setPaying] = useState<Charge | null>(null);
  if (!list || list.items.length === 0) return null;
  const [first] = list.items;
  const several = list.items.length > 1;
  return (
    <div className="charge-notice" role="status">
      <Icon name="nav-wallet" />
      <div>
        <p>
          <strong>
            {name} tem {formatMoney(totalRemaining(list.items))} em aberto
          </strong>
          <span>
            {several
              ? `${list.items.length} cobranças`
              : first &&
                [dueLabel(first.dueDate, list.today), chargeOrigin(first)]
                  .filter(Boolean)
                  .join(" · ")}
          </span>
        </p>
        {!several && first && (
          <button onClick={() => setPaying(first)} type="button">
            Recebi
          </button>
        )}
        {linked && (
          <Link href={`/cobrancas?cliente=${encodeURIComponent(customerId)}`}>
            Ver {several ? "cobranças" : "cobrança"}
          </Link>
        )}
      </div>
      {paying && (
        <ChargePaymentDialog
          charge={paying}
          onClose={() => setPaying(null)}
          onPaid={() => {
            setPaying(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

/** No detalhe do atendimento: marcar que ficou devendo, ou o que falta. */
export function AppointmentCharge({
  appointmentId,
  customerName,
  total,
}: {
  appointmentId: string;
  customerName: string;
  total: number | null;
}) {
  const { list, refresh } = useOpenCharges({ appointmentId });
  const [open, setOpen] = useState<"edit" | "new" | "pay" | null>(null);
  if (!list) return null;
  const [charge] = list.items;
  const close = () => setOpen(null);
  const changed = () => {
    close();
    refresh();
  };
  return (
    <section className="agenda-appt-block charge-block">
      <h2 className="agenda-appt-label">Pagamento</h2>
      {charge ? (
        <>
          <p className="charge-block-line">
            <strong>Falta {formatMoney(charge.remaining)}</strong>
            <span
              className={`charge-due is-${dueState(charge.dueDate, list.today)}`}
            >
              {dueLabel(charge.dueDate, list.today)}
            </span>
          </p>
          {charge.note && <p className="charge-block-note">{charge.note}</p>}
          <p className="charge-links">
            <button onClick={() => setOpen("pay")} type="button">
              Recebi
            </button>
            <button onClick={() => setOpen("edit")} type="button">
              Editar
            </button>
            <Link
              href={`/cobrancas?cliente=${encodeURIComponent(charge.customerId)}`}
            >
              Ver em Cobranças
            </Link>
          </p>
        </>
      ) : (
        <p className="charge-links">
          <button onClick={() => setOpen("new")} type="button">
            Marcar que ficou devendo
          </button>
        </p>
      )}
      {(open === "new" || open === "edit") && (
        <ChargeFormDialog
          appointment={{ customerName, id: appointmentId, total }}
          charge={open === "edit" ? charge : undefined}
          onClose={close}
          onSaved={changed}
        />
      )}
      {open === "pay" && charge && (
        <ChargePaymentDialog charge={charge} onClose={close} onPaid={changed} />
      )}
    </section>
  );
}

const SHOWN = 3;

/** No Início: quem prometeu pagar hoje e quem passou do prazo. */
export function DueCharges() {
  const { list, refresh } = useOpenCharges({});
  const [paying, setPaying] = useState<Charge | null>(null);
  useLiveRefresh(refresh);
  const due = (list?.items ?? []).filter((charge) =>
    ["overdue", "today"].includes(dueState(charge.dueDate, list?.today ?? "")),
  );
  if (!list || due.length === 0) return null;
  return (
    <section
      aria-labelledby="due-charges-heading"
      className="card dashboard-card due-charges"
    >
      <header className="dashboard-card-head">
        <h2 id="due-charges-heading">
          Para cobrar hoje · {formatMoney(totalRemaining(due))}
        </h2>
        <Link className="dashboard-link" href="/cobrancas">
          Ver cobranças
        </Link>
      </header>
      <ul>
        {due.slice(0, SHOWN).map((charge) => (
          <li key={charge.id}>
            <span className="charges-copy">
              <strong>{chargeName(charge)}</strong>
              <span
                className={`charge-due is-${dueState(charge.dueDate, list.today)}`}
              >
                {dueLabel(charge.dueDate, list.today)}
              </span>
            </span>
            <strong>{formatMoney(charge.remaining)}</strong>
            <Button
              aria-label={`Recebi de ${chargeName(charge)}`}
              onClick={() => setPaying(charge)}
              type="button"
              variant="secondary"
            >
              Recebi
            </Button>
          </li>
        ))}
      </ul>
      {due.length > SHOWN && (
        <p className="field-help">E mais {due.length - SHOWN}.</p>
      )}
      {paying && (
        <ChargePaymentDialog
          charge={paying}
          onClose={() => setPaying(null)}
          onPaid={() => {
            setPaying(null);
            refresh();
          }}
        />
      )}
    </section>
  );
}
