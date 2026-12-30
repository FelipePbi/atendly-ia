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

import { CustomerAreaVisitsBlock } from "./AreaVisitsCard";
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
  REFERRAL: "Indicação",
  VISIT: "Visita",
  WELCOME: "Já era cliente",
} as const;

type Entry = CustomerLoyalty["entries"][number];

/** Por que um selo deixou de valer. */
function voidedLabel(entry: Entry): string {
  const when = entry.voidedOn ? ` em ${dayMonth(entry.voidedOn)}` : "";
  switch (entry.voidReason) {
    case "OWNER":
      return `Cancelado por você${when}${entry.voidNote ? `: ${entry.voidNote}` : ""}`;
    case "NO_SHOW":
      return `Desfeito${when}: ela faltou`;
    case "APPOINTMENT_DELETED":
      return `Desfeito${when}: atendimento excluído`;
    case "REFERRAL_UNDONE":
      return `Desfeito${when}: indicação desfeita ou trocada`;
    default:
      return `Desfeito${when}`;
  }
}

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
  const [linking, setLinking] = useState(false);
  const [cancelling, setCancelling] = useState<Entry | null>(null);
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
        {data.enabled || card ? "Cartão fidelidade" : "Prêmios"}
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
            data.enabled && (
              <p className="return-profile-copy">
                O cartão começa na próxima visita. O selo aparece no dia
                seguinte.
              </p>
            )
          )}
          {rewards.length > 0 && (
            <ul className="loyalty-profile-rewards">
              {rewards.map((reward) => (
                <li key={reward.id}>
                  <Icon name="gift" />
                  <span>
                    {reward.name}
                    {reward.origin === "REFERRAL" && " (indicação)"}
                  </span>
                  <span className={`loyalty-state is-${reward.state.toLowerCase()}`}>
                    {rewardDetail(reward)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!data.isDependent && (
            <CustomerAreaVisitsBlock customerId={customerId} />
          )}
          {data.entries.length > 0 && (
            <details className="loyalty-adjust">
              <summary>
                Extrato de selos <Icon name="chevron-down" />
              </summary>
              <ul className="loyalty-entries">
                {data.entries.map((entry) => (
                  <li className={entry.voided ? "is-voided" : undefined} key={entry.id}>
                    <span>{dayMonth(entry.date)}</span>
                    <span>
                      <span className="loyalty-entry-label">
                        {ENTRY_LABELS[entry.kind]}
                        {entry.reason ? `: ${entry.reason}` : ""}
                      </span>
                      {entry.completedCard && !entry.voided && (
                        <small>Do cartão que completou</small>
                      )}
                      {entry.voided && <small>{voidedLabel(entry)}</small>}
                    </span>
                    <strong>
                      {entry.quantity > 0 ? "+" : "−"}
                      {Math.abs(entry.quantity)}
                    </strong>
                    {!entry.voided && (
                      <button
                        aria-label={`Cancelar selo de ${dayMonth(entry.date)}: ${ENTRY_LABELS[entry.kind]}`}
                        onClick={() => setCancelling(entry)}
                        type="button"
                      >
                        Cancelar
                      </button>
                    )}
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
              onClick={() => setLinking(true)}
              type="button"
            >
              Link da área dela
            </button>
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
      {cancelling && (
        <CancelStampDialog
          entry={cancelling}
          onClose={() => setCancelling(null)}
          onSaved={(next) => {
            apply(next);
            setCancelling(null);
            showToast("Selo cancelado.");
          }}
        />
      )}
      {linking && (
        <AreaLinkDialog
          customerId={customerId}
          onClose={() => setLinking(false)}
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

/** O link pessoal: copiar, conferir e trocar. A Avenly não o envia sozinha. */
function AreaLinkDialog({
  customerId,
  onClose,
}: {
  customerId: string;
  onClose: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    getProductServices()
      .loyalty.areaLink(customerId)
      .then((link) => {
        if (current) setUrl(link.url);
      })
      .catch((caught: unknown) => {
        if (current)
          setError(
            loyaltyError(caught, "Não foi possível abrir o link. Tente de novo."),
          );
      });
    return () => {
      current = false;
    };
  }, [customerId]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url ?? "");
      showToast("Link copiado.");
    } catch {
      setError("Não foi possível copiar. Selecione o link e copie.");
    }
  }

  async function rotate() {
    setBusy(true);
    setError(null);
    try {
      setUrl((await getProductServices().loyalty.areaLink(customerId, true)).url);
      setConfirming(false);
      showToast("Link trocado. O anterior não abre mais.");
    } catch (caught) {
      setError(
        loyaltyError(caught, "Não foi possível trocar o link. Tente de novo."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog onClose={() => !busy && onClose()} open title="Link da área dela">
      <div className="charge-form">
        <p>
          {confirming
            ? "O link que ela já tem para de abrir. Você precisa mandar o novo."
            : "Mostra os horários, o cartão e as últimas visitas, sem valores. Quem tiver o link vê a página: mande só para ela."}
        </p>
        {!confirming && url && (
          <label className="field">
            <span className="label">Link</span>
            <input
              className="input"
              onFocus={(event) => event.target.select()}
              readOnly
              value={url}
            />
          </label>
        )}
        {!url && !error && <p role="status">Abrindo o link...</p>}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {!confirming && url && (
          <div className="loyalty-profile-actions">
            <a
              className="return-link-button"
              href={url}
              rel="noreferrer"
              target="_blank"
            >
              Ver a página
            </a>
            <button
              className="return-link-button"
              onClick={() => setConfirming(true)}
              type="button"
            >
              Trocar o link
            </button>
          </div>
        )}
        <div className="modal-actions">
          <Button
            disabled={busy}
            onClick={() => (confirming ? setConfirming(false) : onClose())}
            type="button"
            variant="secondary"
          >
            {confirming ? "Voltar" : "Fechar"}
          </Button>
          {confirming ? (
            <Button loading={busy} onClick={() => void rotate()} type="button">
              Trocar
            </Button>
          ) : (
            <Button disabled={!url} onClick={() => void copy()} type="button">
              Copiar link
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

/** Selo por engano (D-250): cancela, com o motivo, e ele fica riscado. */
function CancelStampDialog({
  entry,
  onClose,
  onSaved,
}: {
  entry: Entry;
  onClose: () => void;
  onSaved: (next: CustomerLoyalty) => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    if (!reason.trim()) {
      setError("Conte o motivo: ele fica no extrato.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSaved(
        await getProductServices().loyalty.cancelStamp(entry.id, reason.trim()),
      );
    } catch (caught) {
      setError(
        loyaltyError(caught, "Não foi possível cancelar. Tente de novo."),
      );
      setBusy(false);
    }
  }

  return (
    <Dialog
      onClose={() => !busy && onClose()}
      open
      title="Cancelar este selo?"
    >
      <form className="charge-form" onSubmit={(event) => void save(event)}>
        <p>
          {ENTRY_LABELS[entry.kind]} de {dayMonth(entry.date)}. O selo sai da
          conta e fica riscado no extrato.
          {entry.kind === "VISIT" &&
            " Se ela ganhou o extra por voltar no prazo nesta visita, ele sai junto."}
          {entry.completedCard &&
            " O prêmio deste cartão, que ainda não foi usado, deixa de valer."}
        </p>
        <label className="field">
          <span className="label">Motivo</span>
          <input
            className="input"
            maxLength={LOYALTY_REASON_MAX_LENGTH}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Ex.: marquei duas vezes"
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
            Voltar
          </Button>
          <Button loading={busy} type="submit" variant="danger">
            Cancelar selo
          </Button>
        </div>
      </form>
    </Dialog>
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
  // Uma por folha aberta: tocar duas vezes, ou tentar de novo depois de a rede
  // cair, repete o mesmo pedido e o selo entra uma vez só (D-250).
  const [requestKey] = useState(() => crypto.randomUUID());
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
    if (busy) return;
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
          requestKey,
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
