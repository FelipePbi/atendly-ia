"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useId, useState } from "react";

import {
  type CustomerLoyalty,
  LOYALTY_REASON_MAX_LENGTH,
  LOYALTY_STAMPS_MAX,
} from "@/data";
import { Icon } from "@/shared/icons/Icon";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { showToast } from "@/shared/ui/toastBus";

import { useLoyaltyAccess } from "./loyaltyAccess";
import {
  dayMonth,
  loyaltyError,
  missingLabel,
  progressDetail,
  rewardDetail,
} from "./loyaltyCopy";

const ENTRY_LABELS = {
  MANUAL: "Correção",
  ON_TIME: "Voltou no prazo",
  VISIT: "Visita",
  WELCOME: "Já era cliente",
} as const;

/** Selos, prêmios e correções no perfil da cliente (D-247). */
export function CustomerLoyaltyCard({ customerId }: { customerId: string }) {
  const headingId = useId();
  const access = useLoyaltyAccess();
  // Guardado com a cliente a que pertence: trocar de cliente não mostra os
  // selos da anterior enquanto a leitura nova não chega.
  const [loaded, setLoaded] = useState<{
    customerId: string;
    data: CustomerLoyalty;
  } | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const data = loaded?.customerId === customerId ? loaded.data : null;
  const apply = (next: CustomerLoyalty) =>
    setLoaded({ customerId, data: next });

  useEffect(() => {
    if (!access) return;
    const controller = new AbortController();
    getProductServices()
      .loyalty.customer(customerId, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setLoaded({ customerId, data: next });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [access, customerId]);

  if (!data) return null;
  const { card, rewards } = data;
  // Desligada e sem nada dela: não há o que mostrar.
  if (!data.enabled && !card && rewards.length === 0) return null;

  async function participate(participates: boolean) {
    setBusy(true);
    try {
      apply(
        await getProductServices().loyalty.setParticipation(
          customerId,
          participates,
        ),
      );
      setLeaving(false);
      showToast(
        participates
          ? "Ela voltou para a fidelidade."
          : "Ela saiu da fidelidade. Os selos ficam guardados.",
      );
    } catch {
      showToast("Não foi possível salvar. Tente de novo.", "danger");
    } finally {
      setBusy(false);
    }
  }

  const holder = data.holderName?.trim() || "a responsável";
  return (
    <section
      aria-labelledby={headingId}
      className="resume-history loyalty-profile"
    >
      <h2 className="resume-heading" id={headingId}>
        Cartão fidelidade
      </h2>
      {data.isDependent && (
        <p className="return-profile-meta">
          Soma no cartão de{" "}
          <Link
            className="return-inline-link"
            href={`/clientes/detalhes?id=${encodeURIComponent(data.holderId)}`}
          >
            {holder}
          </Link>
          .
        </p>
      )}
      {!data.participates ? (
        <>
          <p className="return-profile-copy">
            {data.leftBy === "CUSTOMER"
              ? "Ela pediu para sair da fidelidade."
              : "Você tirou esta cliente da fidelidade."}{" "}
            Os selos ficam guardados até vencerem.
          </p>
          <button
            className="return-link-button return-profile-action"
            disabled={busy}
            onClick={() => void participate(true)}
            type="button"
          >
            Trazer de volta
          </button>
        </>
      ) : (
        <>
          {card ? (
            <div className="loyalty-profile-progress">
              <p>
                <strong>
                  {card.stamps} de {card.stampsRequired} selos
                </strong>
                <span>
                  {missingLabel(card)} para: {card.rewardName}
                </span>
              </p>
              <progress
                aria-label={`${card.stamps} de ${card.stampsRequired} selos`}
                max={card.stampsRequired}
                value={card.stamps}
              />
              <p className="return-profile-meta">
                {progressDetail(card)}
                {card.expiringSoon
                  ? ` · os selos vencem em ${dayMonth(card.expiresOn)}`
                  : ""}
              </p>
            </div>
          ) : (
            <p className="return-profile-copy">
              O cartão começa na próxima visita. O selo aparece no dia seguinte.
            </p>
          )}
          {rewards.length > 0 && (
            <ul className="loyalty-profile-rewards">
              {rewards.map((reward) => (
                <li key={reward.id}>
                  <Icon name="gift" />
                  <span>{reward.name}</span>
                  <span className={`loyalty-state is-${reward.state.toLowerCase()}`}>
                    {rewardDetail(reward)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {data.entries.length > 0 && (
            <details className="loyalty-adjust">
              <summary>
                Selos deste cartão <Icon name="chevron-down" />
              </summary>
              <ul className="loyalty-entries">
                {data.entries.map((entry) => (
                  <li key={entry.id}>
                    <span>{dayMonth(entry.date)}</span>
                    <span>
                      {ENTRY_LABELS[entry.kind]}
                      {entry.reason ? `: ${entry.reason}` : ""}
                      {entry.voided ? " (desfeito)" : ""}
                    </span>
                    <strong>
                      {entry.quantity > 0 ? "+" : "−"}
                      {Math.abs(entry.quantity)}
                    </strong>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="loyalty-profile-actions">
            {(data.enabled || card) && (
              <button
                className="return-link-button"
                onClick={() => setAdjusting(true)}
                type="button"
              >
                Corrigir selos
              </button>
            )}
            <button
              className="return-link-button"
              onClick={() => setLeaving(true)}
              type="button"
            >
              Tirar da fidelidade
            </button>
          </div>
        </>
      )}
      {adjusting && (
        <AdjustDialog
          customerId={customerId}
          onClose={() => setAdjusting(false)}
          onSaved={(next) => {
            apply(next);
            setAdjusting(false);
            showToast("Selos corrigidos.");
          }}
          stamps={card?.stamps ?? 0}
        />
      )}
      <Dialog
        onClose={() => !busy && setLeaving(false)}
        open={leaving}
        title="Tirar da fidelidade?"
      >
        <div className="charge-form">
          <p>
            Ela para de ganhar selo. O que já tem fica guardado, e você pode
            trazer de volta quando quiser.
          </p>
          <div className="modal-actions">
            <Button
              disabled={busy}
              onClick={() => setLeaving(false)}
              type="button"
              variant="secondary"
            >
              Cancelar
            </Button>
            <Button
              loading={busy}
              onClick={() => void participate(false)}
              type="button"
            >
              Tirar
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}

function AdjustDialog({
  customerId,
  onClose,
  onSaved,
  stamps,
}: {
  customerId: string;
  onClose: () => void;
  onSaved: (next: CustomerLoyalty) => void;
  stamps: number;
}) {
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // O zero não é correção: passa direto de +1 para −1.
  const step = (by: number) =>
    setQuantity((value) => value + by || value + by * 2);

  async function save(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!reason.trim()) {
      setError("Conte o motivo: ele fica no histórico.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(
        await getProductServices().loyalty.adjust(customerId, {
          quantity,
          reason: reason.trim(),
        }),
      );
    } catch (caught) {
      setError(loyaltyError(caught, "Não foi possível salvar. Tente de novo."));
      setBusy(false);
    }
  }

  return (
    <Dialog onClose={onClose} open title="Corrigir selos">
      <form className="charge-form" onSubmit={(event) => void save(event)}>
        <div className="return-stepper">
          <button
            aria-label="Tirar um selo"
            className="return-stepper-button"
            disabled={stamps + quantity <= 0}
            onClick={() => step(-1)}
            type="button"
          >
            −
          </button>
          <output aria-live="polite" className="loyalty-goal">
            {quantity > 0 ? `+${quantity}` : `−${Math.abs(quantity)}`}
          </output>
          <button
            aria-label="Pôr um selo"
            className="return-stepper-button"
            disabled={quantity >= LOYALTY_STAMPS_MAX}
            onClick={() => step(1)}
            type="button"
          >
            +
          </button>
        </div>
        <p className="field-help">
          Ela fica com {Math.max(0, stamps + quantity)} selos.
        </p>
        <label className="field">
          <span className="label">Motivo</span>
          <input
            className="input"
            maxLength={LOYALTY_REASON_MAX_LENGTH}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Ex.: tinha cartão de papel"
            value={reason}
          />
        </label>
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
            Salvar
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
