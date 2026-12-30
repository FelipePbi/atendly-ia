"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";

import {
  REFERRAL_DEFAULTS,
  REFERRAL_STAMPS_MAX,
  REFERRAL_TEXT_MAX_LENGTH,
  type ReferralProgramInput,
  type ReferralProgramState,
  type ReferralReward,
  type ReferralRewardInput,
  type Service,
} from "@/data";
import { LogoField, useBusinessLogo } from "@/features/loyalty/BusinessLogo";
import { useCardAccess, useReferralAccess } from "@/features/loyalty/loyaltyAccess";
import { Icon } from "@/shared/icons/Icon";
import { PushedBar } from "@/shared/layout/PushedBar";
import { useShellConfig } from "@/shared/layout/ShellConfig";
import { useDeferredLoading } from "@/shared/motion/useDeferredLoading";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { useLeaveGuard } from "@/shared/runtime/useLeaveGuard";
import { BrandLoader } from "@/shared/ui/Brand";
import { Button } from "@/shared/ui/Button";
import { CurrencyInput } from "@/shared/ui/CurrencyInput";
import { StatePanel } from "@/shared/ui/States";
import { showToast } from "@/shared/ui/toastBus";

import { referralError } from "./referralCopy";

const BACK = "/fidelidade/indicacoes";
const VALID_DAYS = [30, 60, 90, 180, 365];

interface Side {
  cents: number | null;
  kind: ReferralRewardInput["kind"];
  serviceId: string | null;
  stamps: number;
  text: string;
}
interface Draft {
  friend: Side;
  referrer: Side;
  /** A amiga e quem indicou ganham a mesma coisa. */
  same: boolean;
  validDays: number;
}

function sideFrom(reward: ReferralReward | undefined): Side {
  return {
    cents: Math.round((reward?.amount ?? REFERRAL_DEFAULTS.amount) * 100),
    kind: reward?.kind ?? "DISCOUNT",
    serviceId: reward?.serviceId ?? null,
    stamps: reward?.stamps ?? 1,
    text: reward?.kind === "TEXT" ? reward.name : "",
  };
}

function toReward(side: Side): ReferralRewardInput | null {
  switch (side.kind) {
    case "DISCOUNT":
      return side.cents ? { amount: side.cents / 100, kind: "DISCOUNT" } : null;
    case "SERVICE":
      return side.serviceId
        ? { kind: "SERVICE", serviceId: side.serviceId }
        : null;
    case "STAMPS":
      return { kind: "STAMPS", stamps: side.stamps };
    case "TEXT":
      return side.text.trim().length >= 3
        ? { kind: "TEXT", text: side.text.trim() }
        : null;
  }
}

interface Loaded {
  cardOn: boolean;
  program: ReferralProgramState["program"];
  services: Service[];
  validDays: number;
}

/**
 * O que cada lado ganha (D-249). Já abre com a sugestão pronta — desconto em
 * reais, igual para as duas — para ligar com um toque.
 */
export function ReferralRewardScreen() {
  const router = useRouter();
  const access = useReferralAccess();
  const hasCard = useCardAccess();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (access === false) router.replace("/fidelidade");
  }, [access, router]);

  useEffect(() => {
    if (!access || hasCard === null) return;
    const controller = new AbortController();
    const product = getProductServices();
    Promise.all([
      product.loyalty.referralProgram(controller.signal),
      // Sem a função do cartão, a rota dele não existe para esta conta.
      hasCard
        ? product.loyalty.program(controller.signal)
        : { program: null },
      product.serviceCatalog.list(controller.signal),
    ])
      .then(([{ program }, card, catalog]) => {
        if (controller.signal.aborted) return;
        setLoaded({
          cardOn: card.program !== null,
          program,
          services: catalog.items.filter((service) => service.active),
          // Quem já escolheu a validade no cartão não escolhe de novo.
          validDays:
            program?.rewardValidDays ??
            card.program?.rewardValidDays ??
            REFERRAL_DEFAULTS.rewardValidDays,
        });
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [access, hasCard, reload]);

  useShellConfig({
    active: "retorno",
    loading: !loaded && !failed,
    module: "directory",
    pushed: true,
    title: "Recompensa da indicação",
  });
  const showLoader = useDeferredLoading(!loaded && !failed);

  if (loaded) return <RewardForm loaded={loaded} />;
  return (
    <div aria-busy={!failed} className="return-page">
      <PushedBar
        backHref={BACK}
        backLabel="Voltar para as indicações"
        title="Recompensa"
      />
      {failed ? (
        <div className="return-content">
          <StatePanel
            actionLabel="Tentar novamente"
            description="Tente novamente em instantes."
            icon="alert"
            onAction={() => {
              setFailed(false);
              setReload((value) => value + 1);
            }}
            title="Não foi possível carregar a recompensa"
            tone="error"
          />
        </div>
      ) : (
        showLoader && <BrandLoader inline label="Carregando a recompensa" />
      )}
    </div>
  );
}

function RewardForm({ loaded }: { loaded: Loaded }) {
  const router = useRouter();
  const { cardOn, program, services } = loaded;
  const initial = useMemo<Draft>(() => {
    const friend = sideFrom(program?.friend);
    const referrer = sideFrom(program?.referrer);
    return {
      friend,
      referrer,
      same: JSON.stringify(friend) === JSON.stringify(referrer),
      validDays: loaded.validDays,
    };
  }, [loaded.validDays, program]);
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const { dialog: leaveDialog, leave } = useLeaveGuard(
    dirty,
    BACK,
    "O que você mudou na recompensa vai ser perdido.",
  );
  const daysId = useId();
  const businessLogo = useBusinessLogo();
  const on = program?.enabled ?? false;
  const change = (values: Partial<Draft>) => {
    setError(null);
    setDraft((current) => ({ ...current, ...values }));
  };
  const days = [...new Set([...VALID_DAYS, draft.validDays])].sort(
    (left, right) => left - right,
  );

  async function run(work: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(null);
    try {
      await work();
      showToast(message);
      leave(() => router.push(BACK));
    } catch (caught) {
      setError(referralError(caught, "Não foi possível salvar. Tente de novo."));
      setBusy(false);
    }
  }

  function save() {
    const friend = toReward(draft.friend);
    const referrer = toReward(draft.same ? draft.friend : draft.referrer);
    if (!friend || !referrer) {
      setError("Complete o que cada uma ganha.");
      return;
    }
    const input: ReferralProgramInput = {
      friend,
      referrer,
      rewardValidDays: draft.validDays,
    };
    void run(
      () => getProductServices().loyalty.saveReferralProgram(input),
      on ? "Recompensa salva." : "Indique e ganhe ligado.",
    );
  }

  return (
    <div className="return-page">
      <PushedBar
        backHref={BACK}
        backLabel="Voltar para as indicações"
        menuItems={
          on
            ? [
                {
                  label: "Desligar indique e ganhe",
                  onSelect: () =>
                    void run(
                      () => getProductServices().loyalty.turnOffReferrals(),
                      "Indique e ganhe desligado.",
                    ),
                },
              ]
            : undefined
        }
        menuLabel="Mais ações da recompensa"
        swipeBack={!dirty}
        title="Recompensa"
      />
      <div className="return-content referral-form">
        <label className="referral-same">
          <input
            checked={draft.same}
            onChange={(event) => change({ same: event.target.checked })}
            type="checkbox"
          />
          <span>As duas ganham a mesma coisa</span>
        </label>
        <SideFields
          cardOn={cardOn}
          legend={draft.same ? "Cada uma ganha" : "A amiga ganha"}
          onChange={(friend) => change({ friend })}
          services={services}
          side={draft.friend}
        />
        {!draft.same && (
          <SideFields
            cardOn={cardOn}
            legend="Quem indicou ganha"
            onChange={(referrer) => change({ referrer })}
            services={services}
            side={draft.referrer}
          />
        )}
        <label className="field" htmlFor={daysId}>
          <span className="label">Vale por</span>
          <select
            className="input"
            id={daysId}
            onChange={(event) =>
              change({ validDays: Number(event.target.value) })
            }
            value={draft.validDays}
          >
            {days.map((value) => (
              <option key={value} value={value}>
                {value} dias
              </option>
            ))}
          </select>
        </label>
        <p className="return-settings-help">
          A amiga usa na primeira visita, junto de um serviço pago. Quem indicou
          ganha depois que ela vier. É um prêmio por visita, contando o do
          cartão.
        </p>
        <LogoField state={businessLogo} />
        {on && dirty && (
          <p className="return-settings-help">
            Quem já foi indicada fica com a recompensa antiga.
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="loyalty-setup-actions">
          <Button loading={busy} onClick={save} type="button">
            {on ? "Salvar" : "Ligar indique e ganhe"}
          </Button>
        </div>
      </div>
      {leaveDialog}
    </div>
  );
}

const KINDS = [
  { label: "Desconto em reais", value: "DISCOUNT" },
  { label: "Um serviço seu", value: "SERVICE" },
  { label: "Selos no cartão", value: "STAMPS" },
  { label: "Outro mimo", value: "TEXT" },
] as const;

function SideFields({
  cardOn,
  legend,
  onChange,
  services,
  side,
}: {
  cardOn: boolean;
  legend: string;
  onChange: (side: Side) => void;
  services: Service[];
  side: Side;
}) {
  const set = (values: Partial<Side>) => onChange({ ...side, ...values });
  return (
    <fieldset className="referral-side">
      <legend>{legend}</legend>
      <div aria-label={legend} className="reminders-chips" role="group">
        {KINDS.map((kind) => (
          <button
            aria-pressed={side.kind === kind.value}
            className={clsx(
              "reminders-chip",
              side.kind === kind.value && "is-active",
            )}
            key={kind.value}
            onClick={() => set({ kind: kind.value })}
            type="button"
          >
            {side.kind === kind.value && <Icon name="check" />}
            {kind.label}
          </button>
        ))}
      </div>
      {side.kind === "DISCOUNT" && (
        <label className="field">
          <span className="label">Valor do desconto</span>
          <CurrencyInput
            className="input"
            defaultValueCents={side.cents}
            onValueChange={(cents) => set({ cents })}
          />
        </label>
      )}
      {side.kind === "SERVICE" && (
        <label className="field">
          <span className="label">Serviço</span>
          <select
            className="input"
            onChange={(event) => set({ serviceId: event.target.value || null })}
            value={side.serviceId ?? ""}
          >
            <option value="">Escolha um serviço</option>
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {side.kind === "STAMPS" &&
        (cardOn ? (
          <label className="field">
            <span className="label">Quantos selos</span>
            <select
              className="input"
              onChange={(event) => set({ stamps: Number(event.target.value) })}
              value={side.stamps}
            >
              {Array.from({ length: REFERRAL_STAMPS_MAX }, (_, index) => (
                <option key={index} value={index + 1}>
                  {index + 1}
                </option>
              ))}
            </select>
            <span className="field-help">
              Os selos entram depois da primeira visita da amiga.
            </span>
          </label>
        ) : (
          <p className="return-settings-help">
            Para dar selos, ligue o cartão fidelidade antes.
          </p>
        ))}
      {side.kind === "TEXT" && (
        <label className="field">
          <span className="label">O que ela ganha</span>
          <input
            className="input"
            maxLength={REFERRAL_TEXT_MAX_LENGTH}
            onChange={(event) => set({ text: event.target.value })}
            placeholder="Ex.: um kit de cuidados"
            value={side.text}
          />
          <span className="field-help">
            A IA diz exatamente este texto. Não muda o preço da visita.
          </span>
        </label>
      )}
    </fieldset>
  );
}
