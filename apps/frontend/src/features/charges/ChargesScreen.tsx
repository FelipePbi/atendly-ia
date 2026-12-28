"use client";

import clsx from "clsx";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { type Charge, type ChargeList } from "@/data";
import { formatMoney } from "@/features/revenue/revenueFormat";
import { Icon } from "@/shared/icons/Icon";
import { useShellConfig } from "@/shared/layout/ShellConfig";
import { useDeferredLoading } from "@/shared/motion/useDeferredLoading";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { recall, remember } from "@/shared/runtime/sessionMemory";
import { useLiveRefresh } from "@/shared/runtime/useLiveRefresh";
import { searchText } from "@/shared/searchText";
import { BrandLoader } from "@/shared/ui/Brand";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { DateField } from "@/shared/ui/pickers/PickerFields";
import { StatePanel } from "@/shared/ui/States";

import {
  chargeError,
  chargeName,
  chargeOrigin,
  type ChargeView,
  dueLabel,
  dueState,
  matchesView,
  shortDate,
  totalRemaining,
} from "./chargeFormat";
import { ChargeFormDialog } from "./ChargeFormDialog";
import { ChargeMessageDialog } from "./ChargeMessageDialog";
import { ChargePaymentDialog } from "./ChargePaymentDialog";

const VIEWS: Array<{ label: string; value: ChargeView }> = [
  { label: "Todas", value: "all" },
  { label: "Atrasadas", value: "overdue" },
  { label: "Hoje", value: "today" },
  { label: "Esta semana", value: "week" },
  { label: "Recebidas", value: "paid" },
];

const EMPTY: Record<ChargeView, string> = {
  all: "",
  overdue: "Ninguém está com o pagamento atrasado.",
  paid: "Nenhum pagamento recebido por aqui ainda.",
  today: "Ninguém prometeu pagar hoje.",
  week: "Ninguém prometeu pagar até domingo.",
};

type Open =
  | { kind: "detail" | "edit" | "pay"; charge: Charge }
  | { kind: "message"; charges: Charge[] }
  | { kind: "new" }
  | null;

type Status = "open" | "paid";
const memoryKey = (status: Status) => `charges:${status}`;

/** `/cobrancas?cliente=<id>`: vindo do perfil ou de um aviso. */
function customerFromLocation(): string | null {
  return typeof window === "undefined"
    ? null
    : new URLSearchParams(window.location.search).get("cliente");
}

/**
 * Cobranças (D-244): quem ficou devendo, quanto e até quando prometeu. A que
 * vence primeiro vem no alto. Os filtros são sobre o que já veio, então mudam
 * na hora; as recebidas são outra leitura.
 */
export function ChargesScreen() {
  const [lists, setLists] = useState<Partial<Record<Status, ChargeList>>>(() => ({
    open: recall<ChargeList>(memoryKey("open")) ?? undefined,
    paid: recall<ChargeList>(memoryKey("paid")) ?? undefined,
  }));
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [view, setView] = useState<ChargeView>("all");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [datesOpen, setDatesOpen] = useState(false);
  const [customerId, setCustomerId] = useState(customerFromLocation);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const status: Status = view === "paid" ? "paid" : "open";
  const list = lists[status];
  const refresh = useCallback(() => setReload((value) => value + 1), []);
  useLiveRefresh(refresh);

  useEffect(() => {
    const controller = new AbortController();
    getProductServices()
      .charges.list({ status }, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        remember(memoryKey(status), next);
        setLists((current) => ({ ...current, [status]: next }));
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [reload, status]);

  useShellConfig({
    active: "cobrancas",
    attention: failed && !list,
    loading: !list && !failed,
    title: "Cobranças",
  });
  const showLoader = useDeferredLoading(!list && !failed);

  const today = list?.today ?? "";
  const shown = useMemo(() => {
    const wanted = searchText(query);
    return (list?.items ?? []).filter(
      (charge) =>
        matchesView(charge, view, today) &&
        (!customerId || charge.customerId === customerId) &&
        (!wanted || searchText(charge.customerName ?? "").includes(wanted)) &&
        (!from || (charge.dueDate !== null && charge.dueDate >= from)) &&
        (!until || (charge.dueDate !== null && charge.dueDate <= until)),
    );
  }, [customerId, from, list, query, today, until, view]);
  const chosen = shown.filter((charge) => selected.has(charge.id));
  const filtering = Boolean(query.trim() || from || until || customerId);

  function applied(charge: Charge) {
    setLists((current) => {
      const items = current.open?.items ?? [];
      const known = items.some((item) => item.id === charge.id);
      const next =
        charge.status !== "OPEN"
          ? items.filter((item) => item.id !== charge.id)
          : known
            ? items.map((item) => (item.id === charge.id ? charge : item))
            : [...items, charge];
      const openList = current.open && {
        ...current.open,
        items: next,
        total: current.open.total + next.length - items.length,
      };
      if (openList) remember(memoryKey("open"), openList);
      return { ...current, open: openList };
    });
    refresh();
  }

  function done(charge: Charge, message: string) {
    applied(charge);
    setOpen(null);
    setNotice(message);
  }

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function clearFilters() {
    setQuery("");
    setFrom("");
    setUntil("");
    if (customerId) {
      setCustomerId(null);
      window.history.replaceState(null, "", "/cobrancas");
    }
  }

  if (!list && !failed) {
    return (
      <div aria-busy="true" className="charges-page">
        {showLoader && <BrandLoader label="Carregando as cobranças" />}
      </div>
    );
  }
  if (!list) {
    return (
      <div className="charges-page">
        <Header onNew={null} />
        <StatePanel
          actionLabel="Tentar novamente"
          description="Tente novamente em instantes."
          icon="alert"
          onAction={refresh}
          title="Não foi possível carregar as cobranças"
          tone="error"
        />
      </div>
    );
  }

  const openItems = lists.open?.items ?? [];
  const nothing = view !== "paid" && openItems.length === 0;
  return (
    <div className="charges-page">
      <Header onNew={() => setOpen({ kind: "new" })} />
      {notice && (
        <p className="charges-notice" role="status">
          <Icon name="check" />
          {notice}
        </p>
      )}
      {openItems.length > 0 && (
        <Totals charges={openItems} today={today} />
      )}
      <div aria-label="Mostrar" className="charges-views" role="group">
        {VIEWS.map((option) => {
          const count =
            option.value === "paid"
              ? 0
              : openItems.filter((item) => matchesView(item, option.value, today))
                  .length;
          return (
            <button
              aria-pressed={view === option.value}
              className={clsx("charges-view", view === option.value && "is-active")}
              key={option.value}
              onClick={() => {
                setView(option.value);
                setSelected(new Set());
              }}
              type="button"
            >
              {option.label}
              {count > 0 && <span>{count}</span>}
            </button>
          );
        })}
      </div>
      {(!nothing || filtering) && (
        <div className="charges-filters">
          <div className="charges-search">
            <Icon name="search" />
            <input
              aria-label="Buscar pelo nome da cliente"
              className="input"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar cliente"
              type="search"
              value={query}
            />
          </div>
          <Button
            aria-expanded={datesOpen}
            onClick={() => setDatesOpen((value) => !value)}
            type="button"
            variant="secondary"
          >
            {from || until ? "Prazo ativo" : "Prazo"}
          </Button>
          {datesOpen && (
            <div className="charges-dates">
              <label className="field">
                <span className="label">Pagar de</span>
                <DateField className="input" onValueChange={setFrom} value={from} />
              </label>
              <label className="field">
                <span className="label">até</span>
                <DateField className="input" min={from || undefined} onValueChange={setUntil} value={until} />
              </label>
            </div>
          )}
          {filtering && (
            <button className="charges-clear" onClick={clearFilters} type="button">
              Limpar filtros
            </button>
          )}
        </div>
      )}
      {failed && (
        <p className="form-error" role="alert">
          Não foi possível atualizar. Mostrando a última leitura.
        </p>
      )}
      {shown.length === 0 ? (
        <StatePanel
          description={
            filtering
              ? "Nenhuma cobrança com esses filtros."
              : nothing
                ? "Quando uma cliente for embora sem pagar, marque no agendamento dela ou em “Nova cobrança”."
                : EMPTY[view]
          }
          icon={filtering ? "search" : "check"}
          title={nothing && !filtering ? "Ninguém está devendo" : "Nada por aqui"}
        />
      ) : (
        <>
          {status === "open" && shown.length > 1 && (
            <label className="charges-all">
              <input
                checked={chosen.length === shown.length}
                onChange={() =>
                  setSelected(
                    chosen.length === shown.length
                      ? new Set()
                      : new Set(shown.map((item) => item.id)),
                  )
                }
                type="checkbox"
              />
              Selecionar todas
            </label>
          )}
          <ul className="charges-list">
            {shown.map((charge) => (
              <li
                className={clsx("charges-row", selected.has(charge.id) && "is-selected")}
                key={charge.id}
              >
                {charge.status === "OPEN" && (
                  <label className="charges-check">
                    <input
                      aria-label={`Selecionar ${chargeName(charge)}`}
                      checked={selected.has(charge.id)}
                      onChange={() => toggle(charge.id)}
                      type="checkbox"
                    />
                  </label>
                )}
                <button
                  className="charges-open"
                  onClick={() => setOpen({ charge, kind: "detail" })}
                  type="button"
                >
                  <span className="charges-copy">
                    <strong>{chargeName(charge)}</strong>
                    <span>{chargeOrigin(charge) || charge.note || "Sem atendimento"}</span>
                    <DueTag charge={charge} today={today} />
                  </span>
                  <Amount charge={charge} />
                </button>
                {charge.status === "OPEN" && (
                  <Button
                    aria-label={`Recebi de ${chargeName(charge)}`}
                    onClick={() => setOpen({ charge, kind: "pay" })}
                    type="button"
                    variant="secondary"
                  >
                    Recebi
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {list.total > list.items.length && (
            <p className="field-help">
              Mostrando {list.items.length} de {list.total}.
            </p>
          )}
        </>
      )}
      {chosen.length > 0 && (
        <div className="charges-bar" role="region" aria-label="Selecionadas">
          <span aria-live="polite">
            <strong>
              {chosen.length === 1 ? "1 selecionada" : `${chosen.length} selecionadas`}
            </strong>
            {formatMoney(totalRemaining(chosen))}
          </span>
          <Button
            onClick={() => setOpen({ charges: chosen, kind: "message" })}
            type="button"
          >
            Enviar lembrete
          </Button>
        </div>
      )}

      {open?.kind === "new" && (
        <ChargeFormDialog
          onClose={() => setOpen(null)}
          onSaved={(charge) => done(charge, `Cobrança de ${chargeName(charge)} anotada.`)}
        />
      )}
      {open?.kind === "edit" && (
        <ChargeFormDialog
          charge={open.charge}
          onClose={() => setOpen(null)}
          onSaved={(charge) => done(charge, "Cobrança atualizada.")}
        />
      )}
      {open?.kind === "pay" && (
        <ChargePaymentDialog
          charge={open.charge}
          onClose={() => setOpen(null)}
          onPaid={(charge) =>
            done(
              charge,
              charge.status === "PAID"
                ? `${chargeName(charge)} quitou.`
                : `Anotado. Falta ${formatMoney(charge.remaining)}.`,
            )
          }
        />
      )}
      {open?.kind === "message" && (
        <ChargeMessageDialog
          charges={open.charges}
          onClose={() => {
            setOpen(null);
            setSelected(new Set());
          }}
          onUpdated={applied}
        />
      )}
      {open?.kind === "detail" && (
        <ChargeDetail
          charge={open.charge}
          onCancelled={(charge) => done(charge, "Cobrança cancelada.")}
          onClose={() => setOpen(null)}
          onEdit={() => setOpen({ charge: open.charge, kind: "edit" })}
          onMessage={() => setOpen({ charges: [open.charge], kind: "message" })}
          onPay={() => setOpen({ charge: open.charge, kind: "pay" })}
          today={today}
        />
      )}
    </div>
  );
}

function Header({ onNew }: { onNew: (() => void) | null }) {
  return (
    <header className="charges-header">
      <div>
        <h1>Cobranças</h1>
        <p>Quem ficou devendo, quanto e até quando.</p>
      </div>
      {onNew && (
        <Button onClick={onNew} type="button">
          Nova cobrança
        </Button>
      )}
    </header>
  );
}

function Totals({ charges, today }: { charges: Charge[]; today: string }) {
  const overdue = charges.filter(
    (charge) => dueState(charge.dueDate, today) === "overdue",
  );
  const people = new Set(charges.map((charge) => charge.customerId)).size;
  return (
    <section aria-label="Total em aberto" className="card charges-total">
      <strong>{formatMoney(totalRemaining(charges))}</strong>
      <span>
        a receber de {people === 1 ? "1 cliente" : `${people} clientes`}
      </span>
      {overdue.length > 0 && (
        <span className="charges-total-late">
          {formatMoney(totalRemaining(overdue))} em atraso
        </span>
      )}
    </section>
  );
}

function DueTag({ charge, today }: { charge: Charge; today: string }) {
  if (charge.status === "PAID") {
    return (
      <span className="charge-due is-paid">
        Recebida{charge.settledAt ? ` em ${localDay(charge.settledAt)}` : ""}
      </span>
    );
  }
  return (
    <span className="charges-tags">
      <span className={`charge-due is-${dueState(charge.dueDate, today)}`}>
        {dueLabel(charge.dueDate, today)}
      </span>
      {charge.lastRemindedAt && (
        <span className="charge-reminded">
          Lembrada em {localDay(charge.lastRemindedAt)}
        </span>
      )}
    </span>
  );
}

function localDay(instant: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(instant));
}

function Amount({ charge }: { charge: Charge }) {
  const paid = charge.status === "PAID";
  return (
    <span className="charges-amount">
      <strong>{formatMoney(paid ? charge.amount : charge.remaining)}</strong>
      {!paid && charge.paidAmount > 0 && (
        <span>de {formatMoney(charge.amount)}</span>
      )}
    </span>
  );
}

function ChargeDetail({
  charge,
  onCancelled,
  onClose,
  onEdit,
  onMessage,
  onPay,
  today,
}: {
  charge: Charge;
  onCancelled: (charge: Charge) => void;
  onClose: () => void;
  onEdit: () => void;
  onMessage: () => void;
  onPay: () => void;
  today: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = charge.status === "OPEN";

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      onCancelled(await getProductServices().charges.cancel(charge.id));
    } catch (caught) {
      setError(chargeError(caught, "Não foi possível cancelar. Tente de novo."));
      setBusy(false);
    }
  }

  return (
    <Dialog
      eyebrow={active ? "Em aberto" : "Recebida"}
      onClose={onClose}
      open
      title={chargeName(charge)}
    >
      <div className="charge-form">
        <div className="charge-detail-head">
          <Amount charge={charge} />
          <DueTag charge={charge} today={today} />
        </div>
        <dl className="charge-facts">
          {charge.appointmentId && (
            <div>
              <dt>Atendimento</dt>
              <dd>
                <Link href={`/agenda/agendamento?id=${encodeURIComponent(charge.appointmentId)}`}>
                  {chargeOrigin(charge) || "Ver atendimento"}
                </Link>
              </dd>
            </div>
          )}
          {charge.paidAmount > 0 && (
            <div>
              <dt>Já pagou</dt>
              <dd>{formatMoney(charge.paidAmount)}</dd>
            </div>
          )}
          {charge.dueDate && (
            <div>
              <dt>Prometeu pagar</dt>
              <dd>{shortDate(charge.dueDate)}</dd>
            </div>
          )}
          {charge.note && (
            <div>
              <dt>Observação</dt>
              <dd>{charge.note}</dd>
            </div>
          )}
        </dl>
        <p className="charge-links">
          <Link href={`/clientes/detalhes?id=${encodeURIComponent(charge.customerId)}`}>
            Ver cliente
          </Link>
          {active && (
            <button onClick={onEdit} type="button">
              Editar
            </button>
          )}
          {active && !confirming && (
            <button
              className="is-danger"
              onClick={() => setConfirming(true)}
              type="button"
            >
              Cancelar cobrança
            </button>
          )}
        </p>
        {confirming && (
          <div className="charge-confirm" role="alert">
            <p>A cobrança sai da lista. O atendimento continua como está.</p>
            <Button loading={busy} onClick={() => void cancel()} type="button" variant="danger">
              Sim, cancelar
            </Button>
            <Button disabled={busy} onClick={() => setConfirming(false)} type="button" variant="tertiary">
              Voltar
            </Button>
          </div>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {active && (
          <div className="modal-actions">
            <Button onClick={onMessage} type="button" variant="secondary">
              Enviar lembrete
            </Button>
            <Button onClick={onPay} type="button">
              Recebi
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
