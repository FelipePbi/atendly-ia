"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";

import type {
  CustomerReferrals,
  ReferralInput,
  ReferralInviteLink,
} from "@/data";
import { useReferralAccess } from "@/features/loyalty/loyaltyAccess";
import { dayMonth } from "@/features/loyalty/loyaltyCopy";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { showToast } from "@/shared/ui/toastBus";

import { ChangeReferrerDialog } from "./ChangeReferrerDialog";
import { PickPersonDialog } from "./PickPersonDialog";
import { personName, referralError, statusLabel } from "./referralCopy";

const profileHref = (id: string) =>
  `/clientes/detalhes?id=${encodeURIComponent(id)}`;

/** No perfil (D-249): por quem ela veio, quem ela indicou e o convite dela. */
export function CustomerReferralCard({ customerId }: { customerId: string }) {
  const headingId = useId();
  const access = useReferralAccess();
  const [loaded, setLoaded] = useState<{
    customerId: string;
    data: CustomerReferrals;
  } | null>(null);
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload((value) => value + 1), []);
  const [open, setOpen] = useState<
    "change" | "friend" | "invite" | "referrer" | { undo: string; who: string } | null
  >(null);
  const [busy, setBusy] = useState(false);
  const data = loaded?.customerId === customerId ? loaded.data : null;

  useEffect(() => {
    if (!access) return;
    const controller = new AbortController();
    Promise.resolve()
      .then(() =>
        getProductServices().loyalty.customerReferrals(
          customerId,
          controller.signal,
        ),
      )
      .then((next) => {
        if (!controller.signal.aborted) setLoaded({ customerId, data: next });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [access, customerId, reload]);

  if (!data) return null;
  const { canInvite, canNote, referred, referredBy } = data;
  if (!data.enabled && !referredBy && referred.length === 0) return null;

  async function undo(id: string) {
    setBusy(true);
    try {
      await getProductServices().loyalty.dismissReferral(id);
      setOpen(null);
      showToast("Indicação desfeita.");
      refresh();
    } catch (caught) {
      showToast(
        referralError(caught, "Não foi possível desfazer. Tente de novo."),
        "danger",
      );
    } finally {
      setBusy(false);
    }
  }

  const register = async (input: ReferralInput) => {
    await getProductServices().loyalty.registerReferral(input);
    setOpen(null);
    showToast("Indicação anotada.");
    refresh();
  };

  return (
    <section
      aria-labelledby={headingId}
      className="resume-history loyalty-profile"
    >
      <h2 className="resume-heading" id={headingId}>
        Indicações
      </h2>
      {referredBy &&
        (referredBy.status === "PENDING" ? (
          <p className="return-profile-copy">
            Ela disse que foi indicada por{" "}
            {referredBy.claimedName ?? "alguém"}. A escolha de quem é fica em
            Fidelidade, em Indique e ganhe.
          </p>
        ) : (
          <p className="return-profile-copy">
            Veio por indicação de{" "}
            {referredBy.referrerId ? (
              <Link
                className="return-inline-link"
                href={profileHref(referredBy.referrerId)}
              >
                {personName(referredBy.referrerName)}
              </Link>
            ) : (
              "alguém que já saiu do cadastro"
            )}
            .
          </p>
        ))}
      {referred.length > 0 ? (
        <ul className="loyalty-entries referral-entries">
          {referred.map((item) => (
            <li key={item.id}>
              {item.friendCustomerId ? (
                <Link
                  className="return-inline-link"
                  href={profileHref(item.friendCustomerId)}
                >
                  {personName(item.friendName)}
                </Link>
              ) : (
                <span>{personName(item.friendName)}</span>
              )}
              <span>
                {item.cameOn
                  ? `Veio em ${dayMonth(item.cameOn)}`
                  : statusLabel(item)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="return-profile-copy">Ainda não indicou ninguém.</p>
      )}
      <div className="loyalty-profile-actions">
        {canInvite && (
          <button
            className="return-link-button"
            onClick={() => setOpen("invite")}
            type="button"
          >
            Presente para amigas
          </button>
        )}
        {canInvite && (
          <button
            className="return-link-button"
            onClick={() => setOpen("friend")}
            type="button"
          >
            Anotar quem ela indicou
          </button>
        )}
        {canNote && (
          <button
            className="return-link-button"
            onClick={() => setOpen("referrer")}
            type="button"
          >
            Anotar quem indicou ela
          </button>
        )}
        {referredBy && referredBy.status !== "PENDING" && (
          <button
            className="return-link-button"
            onClick={() => setOpen("change")}
            type="button"
          >
            Trocar quem indicou
          </button>
        )}
        {referredBy && referredBy.status !== "PENDING" && (
          <button
            className="return-link-button"
            onClick={() =>
              setOpen({
                undo: referredBy.id,
                who: personName(referredBy.referrerName),
              })
            }
            type="button"
          >
            Desfazer indicação
          </button>
        )}
      </div>
      {open === "invite" && (
        <InviteDialog customerId={customerId} onClose={() => setOpen(null)} />
      )}
      {open === "friend" && (
        <PickPersonDialog
          hint="Vale para quem ainda não veio ou veio pela primeira vez há até 30 dias."
          onClose={() => setOpen(null)}
          onPick={async (choice) => {
            // Aqui se escolhe a amiga, sempre da lista: ela não tem código.
            if (!("referrerId" in choice)) return;
            await register({
              friendCustomerId: choice.referrerId,
              referrerId: customerId,
            });
          }}
          title="Quem ela indicou?"
        />
      )}
      {open === "referrer" && (
        <PickPersonDialog
          onClose={() => setOpen(null)}
          onPick={(choice) =>
            register({ friendCustomerId: customerId, ...choice })
          }
          title="Quem indicou ela?"
          withCode
        />
      )}
      {open === "change" && referredBy && (
        <ChangeReferrerDialog
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            refresh();
          }}
          referral={referredBy}
        />
      )}
      {open !== null && typeof open === "object" && (
        <Dialog
          onClose={() => !busy && setOpen(null)}
          open
          title="Desfazer a indicação?"
        >
          <div className="charge-form">
            <p>
              O que {open.who} e a amiga ganharam e ainda não usaram sai das
              duas. O que já foi usado fica.
            </p>
            <div className="modal-actions">
              <Button
                disabled={busy}
                onClick={() => setOpen(null)}
                type="button"
                variant="secondary"
              >
                Cancelar
              </Button>
              <Button
                loading={busy}
                onClick={() => void undo(open.undo)}
                type="button"
              >
                Desfazer
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}

/** O convite é outro link: não abre a área nem diz de quem é. */
function InviteDialog({
  customerId,
  onClose,
}: {
  customerId: string;
  onClose: () => void;
}) {
  const [invite, setInvite] = useState<ReferralInviteLink | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    getProductServices()
      .loyalty.referralInvite(customerId)
      .then((link) => {
        if (current) setInvite(link);
      })
      .catch((caught: unknown) => {
        if (current)
          setError(
            referralError(
              caught,
              "Não foi possível abrir o presente. Tente de novo.",
            ),
          );
      });
    return () => {
      current = false;
    };
  }, [customerId]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(invite?.url ?? "");
      showToast("Link copiado.");
    } catch {
      setError("Não foi possível copiar. Selecione o link e copie.");
    }
  }

  return (
    <Dialog onClose={onClose} open title="Presente para amigas">
      <div className="charge-form">
        <p>
          Para ela mandar às amigas. O link mostra só a oferta e o seu WhatsApp.
          Quem não abrir o link pode dizer o código na conversa ou a você.
        </p>
        {invite && (
          <p className="referral-code">
            <span>Código dela</span>
            <strong>{invite.shareCode}</strong>
          </p>
        )}
        {invite && (
          <label className="field">
            <span className="label">Link</span>
            <input
              className="input"
              onFocus={(event) => event.target.select()}
              readOnly
              value={invite.url}
            />
          </label>
        )}
        {!invite && !error && <p role="status">Abrindo o presente...</p>}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <Button onClick={onClose} type="button" variant="secondary">
            Fechar
          </Button>
          <Button disabled={!invite} onClick={() => void copy()} type="button">
            Copiar link
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
