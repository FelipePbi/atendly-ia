"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import {
  type CardDesign,
  LOYALTY_DEFAULTS,
  LOYALTY_STAMPS_MAX,
  LOYALTY_STAMPS_MIN,
  type LoyaltyAppearance,
  type LoyaltyProgramInput,
  type LoyaltyProgramState,
  type Service,
} from "@/data";
import { Icon } from "@/shared/icons/Icon";
import { PushedBar } from "@/shared/layout/PushedBar";
import { useShellConfig } from "@/shared/layout/ShellConfig";
import { useDeferredLoading } from "@/shared/motion/useDeferredLoading";
import {
  getProductServices,
  useProductRuntime,
} from "@/shared/runtime/ProductRuntime";
import { forget } from "@/shared/runtime/sessionMemory";
import { useLeaveGuard } from "@/shared/runtime/useLeaveGuard";
import { BrandLoader } from "@/shared/ui/Brand";
import { Button } from "@/shared/ui/Button";
import { CurrencyInput } from "@/shared/ui/CurrencyInput";
import { Dialog } from "@/shared/ui/Dialog";
import { StatePanel } from "@/shared/ui/States";
import { showToast } from "@/shared/ui/toastBus";

import { useBusinessLogo } from "./BusinessLogo";
import { CardDesigner } from "./design/CardDesigner";
import { useCardAccess } from "./loyaltyAccess";
import {
  averageVisitValue,
  costLines,
  loyaltyError,
  plural,
} from "./loyaltyCopy";
import { StampCard } from "./StampCard";

const STEPS = ["Prêmio", "Meta", "Aparência", "Regras"] as const;
const DEFAULT_DISCOUNT_CENTS = 2_000;

interface Draft extends Omit<LoyaltyProgramInput, "cardColor" | "reward"> {
  design: CardDesign;
  discountCents: number | null;
  rewardKind: "DISCOUNT" | "SERVICE";
  rewardServiceId: string | null;
}

function draftFrom(
  program: LoyaltyProgramState["program"],
  services: readonly Service[],
  design: CardDesign,
): Draft {
  if (program) {
    return {
      design,
      discountCents:
        program.reward.kind === "DISCOUNT" && program.reward.amount
          ? Math.round(program.reward.amount * 100)
          : DEFAULT_DISCOUNT_CENTS,
      eligibleServiceIds: program.eligibleServiceIds,
      expiryNoticeDays: program.expiryNoticeDays,
      onTimeBonus: program.onTimeBonus,
      reminderLine: program.reminderLine,
      rewardKind: program.reward.kind,
      rewardServiceId: program.reward.serviceId,
      rewardValidDays: program.rewardValidDays,
      stampsRequired: program.stampsRequired,
    };
  }
  return {
    ...LOYALTY_DEFAULTS,
    design,
    discountCents: DEFAULT_DISCOUNT_CENTS,
    eligibleServiceIds: [],
    // Quem tem um serviço só não tem outro para dar de prêmio.
    rewardKind: services.length > 1 ? "SERVICE" : "DISCOUNT",
    rewardServiceId: null,
  };
}

function toInput(draft: Draft): LoyaltyProgramInput | null {
  const { design, discountCents, rewardKind, rewardServiceId, ...rules } =
    draft;
  const rest = { ...rules, cardColor: design.base };
  if (rewardKind === "SERVICE") {
    return rewardServiceId
      ? { ...rest, reward: { kind: "SERVICE", serviceId: rewardServiceId } }
      : null;
  }
  return discountCents
    ? { ...rest, reward: { amount: discountCents / 100, kind: "DISCOUNT" } }
    : null;
}

/**
 * Montar o cartão (D-247): prêmio, meta com o custo à vista e aparência, com
 * o cartão mudando ao lado. O resto já vem preenchido, em "Ajustes".
 */
export function LoyaltySetupScreen() {
  const router = useRouter();
  const access = useCardAccess();
  const [state, setState] = useState<LoyaltyProgramState | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [appearance, setAppearance] = useState<LoyaltyAppearance | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    // A Fidelidade decide para onde ir se só a indicação estiver ligada.
    if (access === false) router.replace("/fidelidade");
  }, [access, router]);

  useEffect(() => {
    if (!access) return;
    const controller = new AbortController();
    const product = getProductServices();
    Promise.all([
      product.loyalty.program(controller.signal),
      product.serviceCatalog.list(controller.signal),
      product.loyalty.appearance(controller.signal),
    ])
      .then(([program, catalog, look]) => {
        if (controller.signal.aborted) return;
        setAppearance(look);
        setServices(catalog.items.filter((service) => service.active));
        setState(program);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [access, reload]);

  useShellConfig({
    active: "retorno",
    loading: !state && !failed,
    module: "directory",
    pushed: true,
    title: "Cartão fidelidade",
  });
  const showLoader = useDeferredLoading(!state && !failed);

  if (state && appearance)
    return <Setup appearance={appearance} services={services} state={state} />;
  return (
    <div aria-busy={!failed} className="return-page">
      <PushedBar
        backHref="/fidelidade"
        backLabel="Voltar para a fidelidade"
        title="Cartão fidelidade"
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
            title="Não foi possível carregar o cartão"
            tone="error"
          />
        </div>
      ) : (
        showLoader && <BrandLoader inline label="Carregando o cartão" />
      )}
    </div>
  );
}

function Setup({
  appearance,
  services,
  state,
}: {
  appearance: LoyaltyAppearance;
  services: Service[];
  state: LoyaltyProgramState;
}) {
  const router = useRouter();
  const { session } = useProductRuntime();
  const { openCards, program } = state;
  const initial = useMemo(
    () => draftFrom(program, services, appearance.card),
    [appearance.card, program, services],
  );
  const [draft, setDraft] = useState(initial);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turningOff, setTurningOff] = useState(false);
  const businessLogo = useBusinessLogo();
  const [art, setArt] = useState(appearance.art);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const change = (values: Partial<Draft>) => {
    setError(null);
    setDraft((current) => ({ ...current, ...values }));
  };
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const { dialog: leaveDialog, leave } = useLeaveGuard(
    dirty,
    "/fidelidade",
    "O que você mudou no cartão vai ser perdido.",
  );

  const rewardService = services.find(
    (service) => service.id === draft.rewardServiceId,
  );
  const rewardName =
    draft.rewardKind === "SERVICE"
      ? (rewardService?.name ?? "Escolha o prêmio")
      : draft.discountCents
        ? `Desconto de R$ ${(draft.discountCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: draft.discountCents % 100 ? 2 : 0 })}`
        : "Desconto";
  const businessName =
    session?.businessProfile?.businessName ||
    session?.tenant.name ||
    "Seu negócio";

  function goTo(next: number) {
    if (next > step && step === 0 && !toInput(draft)) {
      setError(
        draft.rewardKind === "SERVICE"
          ? "Escolha qual serviço é o prêmio."
          : "Informe o valor do desconto.",
      );
      return;
    }
    setError(null);
    setStep(next);
    titleRef.current?.focus();
    window.scrollTo?.({ top: 0 });
  }

  async function save() {
    const input = toInput(draft);
    if (!input) {
      setStep(0);
      return;
    }
    if (!draft.design.title.trim()) {
      setStep(2);
      setError("Escreva o título do cartão, em Textos.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { loyalty } = getProductServices();
      await loyalty.saveAppearance({
        card: draft.design,
        customerLook: appearance.customerLook,
        heroPhoto: appearance.heroPhoto,
        invite: appearance.invite,
        page: appearance.page,
      });
      await loyalty.saveProgram(input);
      forget("loyalty:overview");
      showToast(program ? "Cartão salvo." : "Cartão fidelidade ligado.");
      leave(() => router.push("/fidelidade"));
    } catch (caught) {
      setError(loyaltyError(caught, "Não foi possível salvar. Tente de novo."));
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setError(null);
    try {
      await getProductServices().loyalty.turnOff();
      forget("loyalty:overview");
      showToast("Cartão fidelidade desligado.");
      leave(() => router.push("/fidelidade"));
    } catch {
      setError("Não foi possível desligar. Tente de novo.");
      setBusy(false);
    }
  }

  const last = step === STEPS.length - 1;
  return (
    <div className="return-page">
      <PushedBar
        backHref="/fidelidade"
        backLabel="Voltar para a fidelidade"
        menuItems={
          program
            ? [
                {
                  label: "Desligar cartão fidelidade",
                  onSelect: () => setTurningOff(true),
                },
              ]
            : undefined
        }
        menuLabel="Mais ações do cartão"
        swipeBack={!dirty}
        title="Cartão fidelidade"
      />
      <div className={clsx("loyalty-setup", step === 2 && "is-look")}>
        <div className="loyalty-setup-preview">
          <p className="return-eyebrow">Como a cliente vê</p>
          <StampCard
            animated
            art={art}
            businessName={businessName}
            design={draft.design}
            logo={businessLogo.logo}
            rewardName={rewardName}
            stamps={Math.min(4, draft.stampsRequired - 1)}
            stampsRequired={draft.stampsRequired}
          />
        </div>
        <div className="loyalty-setup-form">
          <ol aria-label="Etapas" className="loyalty-steps">
            {STEPS.map((label, index) => (
              <li
                aria-current={index === step ? "step" : undefined}
                className={clsx(index <= step && "is-done")}
                key={label}
              >
                <button
                  disabled={index > step && !toInput(draft)}
                  onClick={() => goTo(index)}
                  type="button"
                >
                  {index + 1}. {label}
                </button>
              </li>
            ))}
          </ol>
          <h2 className="return-flow-title" ref={titleRef} tabIndex={-1}>
            {step === 0
              ? "O que ela ganha?"
              : step === 1
                ? "Quantos selos completam o cartão?"
                : step === 2
                  ? "A cara do seu cartão"
                  : "As regras do cartão"}
          </h2>
          {step === 0 && (
            <RewardStep change={change} draft={draft} services={services} />
          )}
          {step === 1 && (
            <GoalStep
              change={change}
              draft={draft}
              rewardService={rewardService}
              services={services}
            />
          )}
          {step === 2 && (
            <CardDesigner
              art={art}
              businessName={businessName}
              design={draft.design}
              logo={businessLogo}
              onArt={setArt}
              // Enviar a imagem demora: a escolha entra no que estiver lá.
              onChange={(values) => {
                setError(null);
                setDraft((current) => ({
                  ...current,
                  design: { ...current.design, ...values },
                }));
              }}
              rewardName={rewardName}
            />
          )}
          {step === 3 && (
            <RulesStep change={change} draft={draft} services={services} />
          )}
          {program && openCards > 0 && last && dirty && (
            <p className="return-settings-help">
              {plural(openCards, "cartão aberto termina", "cartões abertos terminam")}{" "}
              na regra antiga. A nova vale para o próximo cartão.
            </p>
          )}
          {error && !turningOff && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="loyalty-setup-actions">
            {step > 0 && (
              <Button
                onClick={() => goTo(step - 1)}
                type="button"
                variant="secondary"
              >
                Voltar
              </Button>
            )}
            {last ? (
              <Button loading={busy} onClick={() => void save()} type="button">
                {program ? "Salvar" : "Ligar cartão"}
              </Button>
            ) : (
              <Button onClick={() => goTo(step + 1)} type="button">
                Continuar
              </Button>
            )}
          </div>
        </div>
      </div>
      <Dialog
        onClose={() => !busy && setTurningOff(false)}
        open={turningOff}
        title="Desligar o cartão fidelidade?"
      >
        <div className="charge-form">
          <p>
            Nenhum cartão novo começa.{" "}
            {openCards > 0
              ? `${plural(openCards, "cliente ainda pode", "clientes ainda podem")} completar o cartão, e os prêmios liberados continuam valendo.`
              : "Os prêmios já liberados continuam valendo."}
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <Button
              disabled={busy}
              onClick={() => setTurningOff(false)}
              type="button"
              variant="secondary"
            >
              Manter ligado
            </Button>
            <Button
              loading={busy}
              onClick={() => void turnOff()}
              type="button"
              variant="danger"
            >
              Desligar
            </Button>
          </div>
        </div>
      </Dialog>
      {leaveDialog}
    </div>
  );
}

interface StepProps {
  change: (values: Partial<Draft>) => void;
  draft: Draft;
}

function RewardStep({
  change,
  draft,
  services,
}: StepProps & { services: Service[] }) {
  const name = useId();
  const kinds = [
    { label: "Um serviço seu", value: "SERVICE" },
    { label: "Desconto em reais", value: "DISCOUNT" },
  ] as const;
  return (
    <>
      <div aria-label="Tipo de prêmio" className="reminders-chips" role="group">
        {kinds.map((kind) => (
          <button
            aria-pressed={draft.rewardKind === kind.value}
            className={clsx(
              "reminders-chip",
              draft.rewardKind === kind.value && "is-active",
            )}
            key={kind.value}
            onClick={() => change({ rewardKind: kind.value })}
            type="button"
          >
            {draft.rewardKind === kind.value && <Icon name="check" />}
            {kind.label}
          </button>
        ))}
      </div>
      {draft.rewardKind === "DISCOUNT" ? (
        <label className="field">
          <span className="label">Valor do desconto</span>
          <CurrencyInput
            className="input"
            defaultValueCents={draft.discountCents}
            onValueChange={(discountCents) => change({ discountCents })}
          />
        </label>
      ) : services.length === 0 ? (
        <p className="return-settings-help">
          Você ainda não tem serviço ativo. Use o desconto em reais ou cadastre
          um serviço.
        </p>
      ) : (
        <fieldset className="loyalty-options">
          <legend className="sr-only">Serviço que é o prêmio</legend>
          {services.map((service) => (
            <label
              className={clsx(
                "loyalty-option",
                draft.rewardServiceId === service.id && "is-checked",
              )}
              key={service.id}
            >
              <input
                checked={draft.rewardServiceId === service.id}
                name={name}
                onChange={() => change({ rewardServiceId: service.id })}
                type="radio"
              />
              <span>{service.name}</span>
              <span className="loyalty-option-price">{priceLabel(service)}</span>
            </label>
          ))}
        </fieldset>
      )}
      <p className="return-settings-help">
        O prêmio sai junto de um serviço pago, um por visita.
      </p>
    </>
  );
}

function priceLabel(service: Service): string {
  return service.priceType === "FIXED" && service.price !== null
    ? service.price.toLocaleString("pt-BR", {
        currency: "BRL",
        style: "currency",
      })
    : "Sem preço fixo";
}

function GoalStep({
  change,
  draft,
  rewardService,
  services,
}: StepProps & { rewardService: Service | undefined; services: Service[] }) {
  const id = useId();
  const visitValue = averageVisitValue(services, draft.eligibleServiceIds);
  const rewardValue =
    draft.rewardKind === "DISCOUNT"
      ? (draft.discountCents ?? 0) / 100
      : rewardService?.priceType === "FIXED"
        ? rewardService.price
        : null;
  const lines = costLines({
    onTimeBonus: draft.onTimeBonus,
    rewardValue,
    stampsRequired: draft.stampsRequired,
    visitValue,
  });
  const set = (value: number) =>
    change({
      stampsRequired: Math.min(
        LOYALTY_STAMPS_MAX,
        Math.max(LOYALTY_STAMPS_MIN, value),
      ),
    });
  return (
    <>
      <div className="return-stepper">
        <button
          aria-label="Um selo a menos"
          className="return-stepper-button"
          disabled={draft.stampsRequired <= LOYALTY_STAMPS_MIN}
          onClick={() => set(draft.stampsRequired - 1)}
          type="button"
        >
          −
        </button>
        <output aria-live="polite" className="loyalty-goal" id={id}>
          {draft.stampsRequired} selos
        </output>
        <button
          aria-label="Um selo a mais"
          className="return-stepper-button"
          disabled={draft.stampsRequired >= LOYALTY_STAMPS_MAX}
          onClick={() => set(draft.stampsRequired + 1)}
          type="button"
        >
          +
        </button>
      </div>
      <p className="return-settings-help">
        {draft.onTimeBonus > 0
          ? `Cada visita vale 1 selo. Voltou no prazo do serviço, ganha mais ${draft.onTimeBonus}.`
          : "Cada visita vale 1 selo."}
      </p>
      <table className="loyalty-cost">
        <caption>Quanto o prêmio custa</caption>
        <thead>
          <tr>
            <th scope="col">Cliente</th>
            <th scope="col">Completa em</th>
            <th scope="col">Equivale a</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.label}>
              <th scope="row">{line.label}</th>
              <td>{plural(line.visits, "visita", "visitas")}</td>
              <td>
                {line.percent === null ? "–" : `${line.percent}% de desconto`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="return-settings-help">
        {lines[0].percent === null || visitValue === null
          ? "Para ver em porcentagem, o prêmio e pelo menos um serviço precisam de preço fixo."
          : `Conta com visitas de ${visitValue.toLocaleString("pt-BR", { currency: "BRL", style: "currency" })}, a média dos seus serviços de preço fixo.`}
      </p>
    </>
  );
}

/** Prazos, avisos e o que conta. Já vem preenchido com o que recomendamos. */
function RulesStep({
  change,
  draft,
  services,
}: StepProps & { services: Service[] }) {
  const all = draft.eligibleServiceIds.length === 0;
  const counts = (id: string) => all || draft.eligibleServiceIds.includes(id);
  function toggle(id: string) {
    const current = all
      ? services.map((service) => service.id)
      : draft.eligibleServiceIds;
    const next = current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id];
    // Sem nenhum marcado o cartão nunca encheria: o último não sai.
    if (next.length === 0) return;
    change({
      eligibleServiceIds: next.length === services.length ? [] : next,
    });
  }
  return (
    <>
      <p className="return-settings-help">
        Já vêm com o que recomendamos. Mude só o que quiser.
      </p>
      <div className="loyalty-rules">
        <Choice
          label="Selos a mais por voltar no prazo"
          onChange={(onTimeBonus) => change({ onTimeBonus })}
          options={[0, 1, 2]}
          render={(value) => (value === 0 ? "Nenhum" : `+${value}`)}
          value={draft.onTimeBonus}
        />
        <Choice
          label="O prêmio liberado vale por"
          onChange={(rewardValidDays) => change({ rewardValidDays })}
          options={[30, 60, 90, 180]}
          render={(value) => `${value} dias`}
          value={draft.rewardValidDays}
        />
        <Choice
          help="Os selos vencem depois de 12 meses sem visita."
          label="Avisar que os selos vão vencer"
          onChange={(expiryNoticeDays) => change({ expiryNoticeDays })}
          options={[15, 30, 60]}
          render={(value) => `${value} dias antes`}
          value={draft.expiryNoticeDays}
        />
        <fieldset className="loyalty-options">
          <legend className="rules-label">No lembrete de horário</legend>
          <label
            className={clsx(
              "loyalty-option",
              draft.reminderLine && "is-checked",
            )}
          >
            <input
              checked={draft.reminderLine}
              onChange={(event) =>
                change({ reminderLine: event.target.checked })
              }
              type="checkbox"
            />
            <span>Dizer quantos selos ela tem</span>
          </label>
        </fieldset>
        {services.length > 1 && (
          <fieldset className="loyalty-options">
            <legend className="rules-label">Serviços que contam</legend>
            {services.map((service) => (
              <label
                className={clsx(
                  "loyalty-option",
                  counts(service.id) && "is-checked",
                )}
                key={service.id}
              >
                <input
                  checked={counts(service.id)}
                  onChange={() => toggle(service.id)}
                  type="checkbox"
                />
                <span>{service.name}</span>
              </label>
            ))}
          </fieldset>
        )}
      </div>
    </>
  );
}

function Choice({
  help,
  label,
  onChange,
  options,
  render,
  value,
}: {
  help?: string;
  label: string;
  onChange: (value: number) => void;
  options: readonly number[];
  render: (value: number) => string;
  value: number;
}) {
  const id = useId();
  const shown = options.includes(value)
    ? options
    : [...options, value].sort((left, right) => left - right);
  return (
    <div aria-labelledby={id} className="reminders-group" role="group">
      <span className="rules-label" id={id}>
        {label}
      </span>
      <div className="reminders-chips">
        {shown.map((option) => (
          <button
            aria-pressed={option === value}
            className={clsx("reminders-chip", option === value && "is-active")}
            key={option}
            onClick={() => onChange(option)}
            type="button"
          >
            {option === value && <Icon name="check" />}
            {render(option)}
          </button>
        ))}
      </div>
      {help && <small className="return-settings-help">{help}</small>}
    </div>
  );
}
