"use client";

import { type FormEvent, useMemo, useState } from "react";

import type { Appointment, LoyaltyReward } from "@/data";
import { PickPersonDialog } from "@/features/referral/PickPersonDialog";
import { personName } from "@/features/referral/referralCopy";
import { formatMoney } from "@/features/revenue/revenueFormat";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Button } from "@/shared/ui/Button";
import { CurrencyInput } from "@/shared/ui/CurrencyInput";
import { Dialog } from "@/shared/ui/Dialog";
import { showToast } from "@/shared/ui/toastBus";

import { useAppointmentsLoyalty } from "./loyaltyAccess";
import { loyaltyError, rewardDetail } from "./loyaltyCopy";

/**
 * Prêmio no detalhe do atendimento (D-247): usar, desfazer e o aviso de que
 * esta visita completa o cartão. Sem nada a dizer, não aparece.
 */
export function AppointmentLoyaltyBlock({
  appointment,
  onChanged,
}: {
  appointment: Appointment;
  /** O atendimento relido: o preço ou o valor final mudou. */
  onChanged: (appointment: Appointment) => void;
}) {
  const ids = useMemo(() => [appointment.id], [appointment.id]);
  const { items, refresh } = useAppointmentsLoyalty(ids);
  const [using, setUsing] = useState<LoyaltyReward | null>(null);
  const [busy, setBusy] = useState(false);
  const [noting, setNoting] = useState(false);
  const loyalty = items?.get(appointment.id);
  if (
    !loyalty ||
    (!loyalty.attached &&
      loyalty.available.length === 0 &&
      !loyalty.completesCard &&
      !loyalty.referredBy &&
      !loyalty.canNoteReferral)
  ) {
    return null;
  }

  async function reread() {
    refresh();
    try {
      onChanged(
        await getProductServices().calendar.getAppointment(appointment.id),
      );
    } catch {
      // A baixa já valeu; o valor na tela se acerta na próxima leitura.
    }
  }

  async function undo(reward: LoyaltyReward) {
    setBusy(true);
    try {
      await getProductServices().loyalty.undoReward(reward.id);
      showToast("O prêmio voltou para a cliente.");
      await reread();
    } catch (caught) {
      showToast(
        loyaltyError(caught, "Não foi possível desfazer. Tente de novo."),
        "danger",
      );
    } finally {
      setBusy(false);
    }
  }

  const { attached, canNoteReferral, referredBy } = loyalty;
  const customer = appointment.customer;
  return (
    <section className="agenda-appt-block loyalty-block">
      <h2 className="agenda-appt-label">Fidelidade</h2>
      {attached ? (
        <>
          <p className="loyalty-block-line">
            <strong>{attached.name}</strong>
            <span>
              {attached.state === "USED"
                ? "Prêmio usado nesta visita"
                : "Prêmio reservado para esta visita"}
              {attached.kind === "DISCOUNT" &&
                appointment.finalValue === null &&
                `. Registre o valor final já com ${formatMoney(attached.amount ?? 0)} de desconto.`}
            </span>
          </p>
          <p className="charge-links">
            <button
              disabled={busy}
              onClick={() => void undo(attached)}
              type="button"
            >
              Desfazer
            </button>
          </p>
        </>
      ) : (
        loyalty.available.map((reward) => (
          <div className="loyalty-block-row" key={reward.id}>
            <p className="loyalty-block-line">
              <strong>Tem prêmio: {reward.name}</strong>
              <span>{rewardDetail(reward)}</span>
            </p>
            <Button
              aria-label={`Usar ${reward.name}`}
              onClick={() => setUsing(reward)}
              type="button"
              variant="secondary"
            >
              Usar
            </Button>
          </div>
        ))
      )}
      {loyalty.completesCard && (
        <p className="loyalty-block-line">
          <span>Esta visita completa o cartão dela.</span>
        </p>
      )}
      {referredBy && (
        <p className="loyalty-block-line">
          <span>
            {referredBy.status === "PENDING"
              ? `Ela disse que foi indicada por ${referredBy.claimedName ?? "alguém"}. Escolha quem é no Início.`
              : `Veio por indicação de ${personName(referredBy.referrerName)}.`}
          </span>
        </p>
      )}
      {canNoteReferral && customer?.id && (
        <p className="charge-links">
          <button onClick={() => setNoting(true)} type="button">
            Anotar quem indicou
          </button>
        </p>
      )}
      {noting && customer?.id && (
        <PickPersonDialog
          onClose={() => setNoting(false)}
          onPick={async (choice) => {
            await getProductServices().loyalty.registerReferral({
              friendCustomerId: customer.id,
              ...choice,
            });
            setNoting(false);
            showToast("Indicação anotada.");
            refresh();
          }}
          title={`Quem indicou ${customer.name ?? "esta cliente"}?`}
          withCode
        />
      )}
      {using && (
        <UseRewardDialog
          appointment={appointment}
          onClose={() => setUsing(null)}
          onUsed={() => {
            setUsing(null);
            showToast("Prêmio usado neste atendimento.");
            void reread();
          }}
          reward={using}
        />
      )}
    </section>
  );
}

function UseRewardDialog({
  appointment,
  onClose,
  onUsed,
  reward,
}: {
  appointment: Appointment;
  onClose: () => void;
  onUsed: () => void;
  reward: LoyaltyReward;
}) {
  const known =
    appointment.finalValue ??
    (appointment.totalPriceType === "FIXED" ? appointment.totalPrice : null);
  const discounted =
    reward.kind === "DISCOUNT" && known !== null
      ? Math.max(0, Math.round((known - (reward.amount ?? 0)) * 100))
      : null;
  const [cents, setCents] = useState<number | null>(discounted);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const included = appointment.services.find(
    (service) => service.serviceId === reward.serviceId,
  );
  const alone =
    included !== undefined && appointment.services.length === 1;

  async function save(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    setBusy(true);
    setError(null);
    try {
      await getProductServices().loyalty.useReward(reward.id, {
        appointmentId: appointment.id,
        ...(reward.kind === "DISCOUNT" && cents !== null
          ? { finalValue: cents / 100 }
          : {}),
        ...(alone ? { standalone: true } : {}),
      });
      onUsed();
    } catch (caught) {
      setError(
        loyaltyError(caught, "Não foi possível usar o prêmio. Tente de novo."),
      );
      setBusy(false);
    }
  }

  return (
    <Dialog
      eyebrow={appointment.customer?.name ?? undefined}
      onClose={onClose}
      open
      title={`Usar ${reward.name}`}
    >
      <form className="charge-form" onSubmit={(event) => void save(event)}>
        {reward.kind === "DISCOUNT" ? (
          <label className="field">
            <span className="label">Valor final do atendimento</span>
            <CurrencyInput
              className="input"
              defaultValueCents={discounted}
              onValueChange={setCents}
            />
            <span className="field-help">
              {known === null
                ? "Este atendimento não tem preço fixo. Informe quanto ela pagou, já com o desconto."
                : `Já com ${formatMoney(reward.amount ?? 0)} de desconto sobre ${formatMoney(known)}.`}
            </span>
          </label>
        ) : reward.kind === "TEXT" ? (
          <p>Entregue junto do atendimento. O valor da visita não muda.</p>
        ) : alone ? (
          <p>
            Este atendimento só tem o prêmio. Ele costuma ir junto de um serviço
            pago. Se usar assim, a visita não dá selo.
          </p>
        ) : included ? (
          <p>
            {reward.name} sai de graça neste atendimento e não entra no seu
            faturamento.
          </p>
        ) : (
          <p>
            {reward.name} não está neste atendimento. Para reservar o tempo,
            inclua o serviço em Editar antes. Se já tem espaço, pode usar assim
            mesmo.
          </p>
        )}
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
            {alone ? "Usar assim mesmo" : "Usar prêmio"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
