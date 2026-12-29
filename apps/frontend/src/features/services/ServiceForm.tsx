"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { type Service } from "@/data";
import { useLoyaltyAccess } from "@/features/loyalty/loyaltyAccess";
import { Icon } from "@/shared/icons/Icon";
import { ListDetailLayout } from "@/shared/layout/ListDetail";
import { PushedBar } from "@/shared/layout/PushedBar";
import { useShellConfig } from "@/shared/layout/ShellConfig";
import { useWideLayout } from "@/shared/layout/useWideLayout";
import { GlideGroup } from "@/shared/motion/GlideGroup";
import { runViewTransition } from "@/shared/motion/viewTransition";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { useLeaveGuard } from "@/shared/runtime/useLeaveGuard";
import {
  type HexColor,
  isHexColor,
  savedServiceColors,
  SERVICE_COLOR_OPTIONS,
  type ServiceColor,
  serviceColorOf,
  swatchProps,
} from "@/shared/serviceColor";
import { CurrencyInput } from "@/shared/ui/CurrencyInput";
import { showToast } from "@/shared/ui/toastBus";

import { ServiceColorPicker } from "./ServiceColorPicker";
import {
  formatServiceDuration,
  formatServicePreview,
  formatServicePrice,
  formatServiceRecurrence,
} from "./serviceFormatting";
import {
  BUFFER_MESSAGE,
  bufferProblem,
  DESCRIPTION_MAX_LENGTH,
  DURATION_MESSAGE,
  durationProblem,
  PRICE_REQUIRED_MESSAGE,
  priceProblem,
} from "./serviceLimits";
import {
  DirectoryState,
  isServiceNameTaken,
  requestError,
  SERVICE_NAME_TAKEN_MESSAGE,
  ServiceListPanel,
  useServiceListData,
} from "./ServiceList";
import { ServicePriceSheet } from "./ServicePriceSheet";
import { ServiceRecurrenceSheet } from "./ServiceRecurrenceSheet";

const priceTypeOptions: Array<{
  value: Service["priceType"];
  label: string;
}> = [
  { value: "FIXED", label: "Fixo" },
  { value: "STARTING_AT", label: "A partir de" },
  { value: "ON_REQUEST", label: "Sob consulta" },
  { value: "NOT_INFORMED", label: "Sem preço" },
];

const NAME_REQUIRED_MESSAGE = "Informe o nome do serviço.";
const COLOR_REQUIRED_MESSAGE = "Escolha uma cor para o serviço.";

type FieldErrors = Partial<
  Record<"buffers" | "color" | "duration" | "name" | "price", string | null>
>;

/** Texto que o navegador não lê como número ("-", "1e") chega como vazio. */
function hasUnreadableNumber(form: HTMLFormElement, name: string): boolean {
  const field = form.elements.namedItem(name);
  return field instanceof HTMLInputElement && field.validity.badInput;
}

const colorTokenOptions = SERVICE_COLOR_OPTIONS;

/*
 * S4 colapsa nome, duração e preço numa linha-resumo. Aqui a linha abre
 * expandida: o gate "a 45-minute service saves through the form" preenche a
 * duração assim que /servicos/editar carrega, sem tocar na linha, e o Goal088
 * o quer sem mudança. D-103 registra a divergência.
 */
const ESSENTIALS_OPEN_ON_EDIT = true;

type BufferField = "bufferBefore" | "bufferAfter";
type OptionKey =
  "color" | "description" | "recurrence" | "buffers" | "instruction";

const bufferFields: Array<{ name: BufferField; label: string; short: string }> =
  [
    {
      label: "Intervalo antes do atendimento",
      name: "bufferBefore",
      short: "Antes",
    },
    {
      label: "Intervalo depois do atendimento",
      name: "bufferAfter",
      short: "Depois",
    },
  ];

function formatRecurrenceValue(value: string): string {
  const days = value === "" ? null : Number(value);
  const text = formatServiceRecurrence(
    days !== null && Number.isFinite(days) && days > 0 ? days : null,
  );
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Não";
}

function OptionRow({
  aside,
  children,
  error = false,
  id,
  onToggle,
  open,
  swatch,
  title,
  value,
  valueAction,
}: {
  aside?: string;
  children: ReactNode;
  error?: boolean;
  id: OptionKey;
  onToggle: () => void;
  open: boolean;
  swatch?: ReactNode;
  title: string;
  value: string;
  valueAction?: { expanded: boolean; onClick: () => void };
}) {
  const editorId = `service-option-${id}`;
  return (
    <div
      className={`service-option${open ? " is-open" : ""}${error ? " has-error" : ""}`}
      data-option={id}
    >
      <button
        aria-controls={editorId}
        aria-expanded={open}
        className="service-option-row"
        type="button"
        onClick={onToggle}
      >
        <span className="service-option-title">
          {title}
          {open && aside ? (
            <span className="service-option-aside"> {aside}</span>
          ) : null}
        </span>
        <span className="service-option-value">
          {swatch}
          <span className="service-option-value-text">{value}</span>
          <Icon className="service-option-chevron" name="chevron-right" />
        </span>
      </button>
      {open && valueAction ? (
        <button
          aria-expanded={valueAction.expanded}
          aria-haspopup="dialog"
          className="service-option-value-action"
          type="button"
          onClick={valueAction.onClick}
        >
          {value}
        </button>
      ) : null}
      <div className="service-option-editor" hidden={!open} id={editorId}>
        {children}
      </div>
    </div>
  );
}

const checkMark = (
  <svg
    aria-hidden="true"
    fill="none"
    height="16"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth="3"
    viewBox="0 0 24 24"
    width="16"
  >
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

function priceRequiresValue(priceType: Service["priceType"]): boolean {
  return priceType === "FIXED" || priceType === "STARTING_AT";
}

export function ServiceForm({
  edit,
  serviceId,
}: {
  edit: boolean;
  serviceId?: string;
}) {
  const wide = useWideLayout();
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  // O catálogo vem da lista que o layout de `/servicos` guarda: abrir ou
  // trocar de serviço não busca a lista de novo.
  const list = useServiceListData();
  const catalog = list.result;
  const [service, setService] = useState<Service | null>(null);
  const [name, setName] = useState("");
  const [durationValue, setDurationValue] = useState("");
  const [priceType, setPriceType] = useState<Service["priceType"]>("FIXED");
  const [priceCents, setPriceCents] = useState<number | null>(null);
  const [active, setActive] = useState(true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const priceError = errors.price ?? null;
  const colorError = errors.color ?? null;
  const setFieldError = (key: keyof FieldErrors, problem: string | null) =>
    setErrors((current) =>
      (current[key] ?? null) === problem
        ? current
        : { ...current, [key]: problem },
    );
  const setPriceError = (problem: string | null) =>
    setFieldError("price", problem);
  const setColorError = (problem: string | null) =>
    setFieldError("color", problem);
  const formRef = useRef<HTMLFormElement>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const [color, setColor] = useState<ServiceColor | "">("");
  const [pickerOpen, setPickerOpen] = useState(false);
  // Estável: o Dialog refaz o foco quando `onClose` muda, e uma função nova a
  // cada render tirava o foco do campo do código da cor a cada tecla.
  const closePicker = useCallback(() => setPickerOpen(false), []);
  const [essentialsOpen, setEssentialsOpen] = useState(ESSENTIALS_OPEN_ON_EDIT);
  const loyaltyAccess = useLoyaltyAccess();
  const [discreet, setDiscreet] = useState(false);
  const [recurrenceValue, setRecurrenceValue] = useState("");
  const [recurrenceSheetOpen, setRecurrenceSheetOpen] = useState(false);
  const [priceSheetOpen, setPriceSheetOpen] = useState(false);
  // Estáveis pelo mesmo motivo de `closePicker`.
  const closeRecurrenceSheet = useCallback(
    () => setRecurrenceSheetOpen(false),
    [],
  );
  const closePriceSheet = useCallback(() => setPriceSheetOpen(false), []);
  // "Aplicar" na folha do preço remonta o campo do valor com o valor novo.
  const [priceRevision, setPriceRevision] = useState(0);
  const [description, setDescription] = useState("");
  const [openOptions, setOpenOptions] = useState<ReadonlySet<OptionKey>>(
    new Set(),
  );
  const [buffers, setBuffers] = useState<Record<BufferField, string>>({
    bufferAfter: "0",
    bufferBefore: "0",
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [aiInstructionValue, setAiInstructionValue] = useState("");
  const [aiInstructionOriginal, setAiInstructionOriginal] = useState("");
  const [aiInstructionReadError, setAiInstructionReadError] = useState(false);
  const [createdServiceId, setCreatedServiceId] = useState<string | null>(null);
  // O primeiro serviço entra com uma animação curta. A troca de um serviço por
  // outro com a lista ao lado é um crossfade da View Transition `service-swap`:
  // o anterior fica até o novo chegar e sai enquanto ele entra, sem passar
  // por painel vazio nem esqueleto (mesmo ajuste do perfil de Clientes).
  const [enterId, setEnterId] = useState<string | null>(null);
  const shownIdRef = useRef<string | null>(null);

  const reviewMode =
    edit &&
    service !== null &&
    (service.needsReview || service.durationMinutes === null);
  const guard = useLeaveGuard(
    dirty,
    "/servicos",
    "O que você mudou neste serviço vai ser perdido.",
  );

  // O erro aparece onde a pessoa está olhando: com os blocos já abertos, o
  // primeiro campo com problema recebe o foco e vem para a tela.
  useEffect(() => {
    if (focusRequest === 0) return;
    const invalid = formRef.current?.querySelector<HTMLElement>(
      '[aria-invalid="true"]',
    );
    const target = invalid?.querySelector<HTMLElement>("input") ?? invalid;
    target?.focus({ preventScroll: true });
    invalid?.scrollIntoView?.({ block: "center" });
  }, [focusRequest]);

  function showErrors(next: FieldErrors) {
    setErrors(next);
    if (next.name || next.duration || next.price) setEssentialsOpen(true);
    setOpenOptions((current) => {
      const open = new Set(current);
      if (next.buffers) open.add("buffers");
      if (next.color) open.add("color");
      return open;
    });
    setFocusRequest((value) => value + 1);
  }

  useEffect(() => {
    if (!edit || !catalog) return;
    const found = catalog.items.find((item) => item.id === serviceId);
    if (!found) return;
    // O catálogo atualizado (outro aviso de mudança) não apaga o que a pessoa
    // já digitou no serviço aberto.
    if (found.id === shownIdRef.current) return;
    const controller = new AbortController();
    void getProductServices()
      .serviceCatalog.getAiInstruction(found.id, controller.signal)
      .then(
        (result) => ({ content: result.content, readError: false }),
        () => ({ content: "", readError: true }),
      )
      .then((instruction) => {
        if (controller.signal.aborted) return;
        const swapping = shownIdRef.current !== null;
        shownIdRef.current = found.id;
        const show = () => {
          setEnterId(swapping ? null : found.id);
          setService(found);
          setDirty(false);
          setMessage(null);
          setErrors({});
          setActive(found.active);
          setCreatedServiceId(null);
          setEssentialsOpen(ESSENTIALS_OPEN_ON_EDIT);
          setOpenOptions(new Set());
          setRecurrenceSheetOpen(false);
          setPriceSheetOpen(false);
          setName(found.name);
          setDurationValue(
            found.durationMinutes === null ? "" : String(found.durationMinutes),
          );
          setPriceType(found.priceType);
          setPriceCents(
            found.price === null ? null : Math.round(found.price * 100),
          );
          setColor(serviceColorOf(found) ?? "");
          setDescription(found.description ?? "");
          setDiscreet(found.discreet ?? false);
          setRecurrenceValue(
            found.recurrenceIntervalDays === null
              ? ""
              : String(found.recurrenceIntervalDays),
          );
          setBuffers({
            bufferAfter: String(found.bufferAfterMinutes ?? 0),
            bufferBefore: String(found.bufferBeforeMinutes ?? 0),
          });
          setAiInstructionValue(instruction.content);
          setAiInstructionOriginal(instruction.content);
          setAiInstructionReadError(instruction.readError);
        };
        if (swapping)
          void runViewTransition(show, {
            fadeOnReducedMotion: true,
            types: ["service-swap"],
          });
        else show();
      });
    return () => controller.abort();
  }, [catalog, edit, serviceId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A validação é daqui, não a do navegador (`noValidate`): com o campo
    // errado num bloco fechado, o navegador barrava o envio sem mostrar nada
    // (revisão de 2026-12-25).
    const form = event.currentTarget;
    const found: FieldErrors = {
      buffers:
        hasUnreadableNumber(form, "bufferBefore") ||
        hasUnreadableNumber(form, "bufferAfter")
          ? BUFFER_MESSAGE
          : (bufferProblem(buffers.bufferBefore) ??
            bufferProblem(buffers.bufferAfter)),
      // Decisão de 2026-10-12: a cor é obrigatória na criação manual e não
      // pode ser removida na edição. Sem pré-seleção: a pessoa escolhe.
      color: color === "" ? COLOR_REQUIRED_MESSAGE : null,
      duration: hasUnreadableNumber(form, "duration")
        ? DURATION_MESSAGE
        : durationProblem(durationValue),
      name: name.trim() === "" ? NAME_REQUIRED_MESSAGE : null,
      price: !priceRequiresValue(priceType)
        ? null
        : priceCents === null
          ? PRICE_REQUIRED_MESSAGE
          : priceProblem(priceCents),
    };
    if (color === "" || Object.values(found).some(Boolean)) {
      showErrors(found);
      return;
    }
    setErrors({});
    setBusy(true);
    setMessage(null);
    try {
      const buffersBefore = buffers.bufferBefore.trim();
      const buffersAfter = buffers.bufferAfter.trim();
      const recurrence = recurrenceValue.trim();
      const trimmedDescription = description.trim();
      const input = {
        active: edit ? active : true,
        bufferAfterMinutes: buffersAfter === "" ? 0 : Number(buffersAfter),
        bufferBeforeMinutes: buffersBefore === "" ? 0 : Number(buffersBefore),
        ...(isHexColor(color) ? { colorHex: color } : { colorToken: color }),
        description: trimmedDescription === "" ? null : trimmedDescription,
        durationMinutes: durationValue === "" ? null : Number(durationValue),
        name: name.trim(),
        price: priceRequiresValue(priceType) ? (priceCents ?? 0) / 100 : null,
        priceType,
        recurrenceIntervalDays: recurrence === "" ? null : Number(recurrence),
        ...(loyaltyAccess ? { discreet } : {}),
      } as const;
      const existingId = (edit && service?.id) || createdServiceId;
      const savedService = existingId
        ? await getProductServices().serviceCatalog.update(existingId, input)
        : await getProductServices().serviceCatalog.create(input);
      if (!existingId) setCreatedServiceId(savedService.id);
      if (
        !aiInstructionReadError &&
        aiInstructionValue !== aiInstructionOriginal
      ) {
        try {
          await getProductServices().serviceCatalog.updateAiInstruction(
            savedService.id,
            aiInstructionValue,
          );
        } catch (caught: unknown) {
          setMessage(
            requestError(
              caught,
              "Serviço salvo, mas não foi possível salvar as instruções para a IA.",
            ),
          );
          return;
        }
      }
      showToast(
        savedService.needsReview
          ? "Serviço salvo. Falta a duração para a IA oferecer."
          : existingId
            ? "Serviço salvo."
            : "Serviço criado.",
      );
      guard.leave(() => router.replace("/servicos"));
    } catch (caught: unknown) {
      if (isServiceNameTaken(caught))
        showErrors({ name: SERVICE_NAME_TAKEN_MESSAGE });
      else
        setMessage(requestError(caught, "Não foi possível salvar o serviço."));
    } finally {
      setBusy(false);
    }
  }

  function changeDuration(value: string) {
    setDirty(true);
    setDurationValue(value);
    setFieldError("duration", durationProblem(value));
  }

  function incrementDuration() {
    changeDuration(
      durationValue === "" ? "5" : String(Number(durationValue) + 5),
    );
  }

  function decrementDuration() {
    if (durationValue === "") return;
    changeDuration(String(Math.max(5, Number(durationValue) - 5)));
  }

  const preview = formatServicePreview({
    durationMinutes: durationValue === "" ? null : Number(durationValue),
    name,
    priceCents,
    priceType,
  });

  const durationMinutes = durationValue === "" ? null : Number(durationValue);
  const durationReady =
    durationValue !== "" && durationProblem(durationValue) === null;
  const showImportPriceNote =
    service?.reviewOrigin === "IMPORT" && service.price !== null;
  const summary = [
    name.trim() || "Sem nome",
    formatServiceDuration(durationMinutes),
    priceRequiresValue(priceType) && priceCents === null
      ? "sem preço informado"
      : formatServicePrice({
          price: priceCents === null ? null : priceCents / 100,
          priceType,
        }),
  ].join(" · ");
  const recurrenceText = formatRecurrenceValue(recurrenceValue);
  const bufferBeforeMinutes = Number(buffers.bufferBefore) || 0;
  const bufferAfterMinutes = Number(buffers.bufferAfter) || 0;
  const buffersText =
    bufferBeforeMinutes === 0 && bufferAfterMinutes === 0
      ? "Nenhum"
      : `Antes ${bufferBeforeMinutes} · Depois ${bufferAfterMinutes}`;
  const savedColors = useMemo(
    () =>
      savedServiceColors(catalog?.items ?? [], {
        excludeId: edit ? serviceId : null,
        extra: [service?.colorHex, color],
      }),
    [catalog, color, edit, service?.colorHex, serviceId],
  );
  const colorLabel = isHexColor(color)
    ? "Personalizada"
    : (colorTokenOptions.find((option) => option.value === color)?.label ??
      "Escolha uma cor");
  const descriptionText = description.trim() || "Opcional";
  const instructionText = aiInstructionValue.trim() ? "Definidas" : "Nenhuma";

  function toggleOption(key: OptionKey) {
    setOpenOptions((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  function changeBuffer(field: BufferField, value: string) {
    const next = { ...buffers, [field]: value };
    setDirty(true);
    setBuffers(next);
    setFieldError(
      "buffers",
      bufferProblem(next.bufferBefore) ?? bufferProblem(next.bufferAfter),
    );
  }

  function stepBuffer(field: BufferField, delta: number) {
    const value = Number(buffers[field] || "0");
    changeBuffer(field, String(Math.max(0, value + delta)));
  }

  // Sem o catálogo não há o que editar: a falha da lista é a falha da tela.
  const missing =
    edit && catalog && !catalog.items.some((item) => item.id === serviceId)
      ? serviceId
        ? "Serviço não encontrado."
        : "Selecione um serviço na lista para editar."
      : null;
  const failure = missing ?? (catalog ? null : list.error);
  const refreshing = Boolean(
    edit && service && serviceId !== service.id && !failure,
  );

  useShellConfig({
    active: "servicos",
    loading: !catalog && !failure,
    module: "directory",
    pushed: true,
    title: edit ? "Editar serviço" : "Novo serviço",
  });

  const priceTypeLabel =
    priceTypeOptions.find((option) => option.value === priceType)?.label ??
    "Fixo";
  const priceTypeControl = (
    <GlideGroup className="directory-segmented">
      {priceTypeOptions.map((option) => (
        <label key={option.value}>
          <input
            checked={priceType === option.value}
            name="price-mode"
            type="radio"
            value={option.value}
            onChange={() => {
              setDirty(true);
              setPriceType(option.value);
              setPriceError(null);
            }}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </GlideGroup>
  );
  const priceInput = (
    <CurrencyInput
      aria-describedby={
        reviewMode && showImportPriceNote
          ? "service-price-help service-price-import-note"
          : "service-price-help"
      }
      aria-invalid={priceError ? true : undefined}
      aria-label={priceType === "STARTING_AT" ? "Valor inicial" : "Preço"}
      className="input"
      defaultValueCents={priceCents}
      hideSymbol={reviewMode}
      key={`${service?.id ?? "new"}-${priceRevision}`}
      onValueChange={(value) => {
        setDirty(true);
        setPriceCents(value);
        setPriceError(priceProblem(value));
      }}
      placeholder={reviewMode ? "0,00" : "R$ 0,00"}
    />
  );
  const priceHelp = (
    <span
      className={priceError ? "field-help is-error" : "sr-only"}
      id="service-price-help"
      role={priceError ? "alert" : undefined}
    >
      {priceError ??
        "Uma alteração vale para novos agendamentos; o histórico é preservado."}
    </span>
  );

  const priceSheet = priceSheetOpen ? (
    <ServicePriceSheet
      initialCents={priceCents}
      initialType={priceType}
      name={name}
      onApply={(nextType, cents) => {
        setDirty(true);
        setPriceType(nextType);
        setPriceCents(cents);
        setPriceError(null);
        setPriceRevision((value) => value + 1);
        setPriceSheetOpen(false);
      }}
      onClose={closePriceSheet}
    />
  ) : null;

  const colorOption = (
    <OptionRow
      error={colorError !== null}
      id="color"
      open={openOptions.has("color")}
      swatch={
        <span
          aria-hidden="true"
          className={color ? "service-color-dot" : "service-color-dot is-none"}
          {...swatchProps(color || null)}
        />
      }
      title="Cor na agenda"
      value={colorLabel}
      onToggle={() => toggleOption("color")}
    >
      <div
        aria-describedby={colorError ? "service-color-error" : undefined}
        aria-invalid={colorError ? true : undefined}
        aria-label="Cor na agenda"
        aria-required="true"
        className="service-color-choices"
        role="radiogroup"
      >
        {colorTokenOptions.map((option) => (
          <label className="service-color-choice" key={option.value}>
            <input
              checked={color === option.value}
              name="service-color"
              type="radio"
              value={option.value}
              onChange={() => {
                setColor(option.value);
                setColorError(null);
              }}
            />
            <span
              aria-hidden="true"
              className="service-color-circle"
              data-color={option.value}
            >
              {color === option.value && checkMark}
            </span>
            <span className="sr-only">{option.label}</span>
          </label>
        ))}
        {isHexColor(color) && (
          <label className="service-color-choice">
            <input
              checked
              name="service-color"
              type="radio"
              value={color}
              onChange={() => setColorError(null)}
            />
            <span
              aria-hidden="true"
              className="service-color-circle"
              {...swatchProps(color)}
            >
              {checkMark}
            </span>
            <span className="sr-only">Cor personalizada</span>
          </label>
        )}
        <button
          aria-label="Escolher outra cor"
          className="service-color-more"
          type="button"
          onClick={() => setPickerOpen(true)}
        >
          <span>
            <Icon name="plus" />
          </span>
        </button>
      </div>
      {colorError ? (
        <span
          className="service-color-error"
          id="service-color-error"
          role="alert"
        >
          {colorError}
        </span>
      ) : (
        <span className="service-option-help">
          Seis cores sugeridas ou toque em <strong>+</strong> para escolher
          qualquer outra no seletor de cores, onde ficam também as suas cores já
          usadas em outros serviços.
        </span>
      )}
      <div className="service-agenda-preview">
        <span className="service-agenda-preview-label">Assim na agenda</span>
        <div className="service-agenda-preview-row">
          <span className="service-agenda-preview-time">15:30</span>
          <span
            aria-hidden="true"
            className="service-agenda-preview-bar"
            {...swatchProps(color || null)}
          />
          <span className="service-agenda-preview-body">
            <span className="service-agenda-preview-name">Cliente</span>
            <span className="service-agenda-preview-line">{summary}</span>
          </span>
        </div>
      </div>
      {pickerOpen && (
        <ServiceColorPicker
          initial={isHexColor(color) ? color : null}
          open
          saved={savedColors}
          serviceName={name.trim()}
          summary={summary}
          onClose={closePicker}
          onPick={(picked: HexColor) => {
            setDirty(true);
            setColor(picked);
            setColorError(null);
            setPickerOpen(false);
          }}
        />
      )}
    </OptionRow>
  );

  const nameError = errors.name ? (
    <span className="field-help is-error" id="service-name-error" role="alert">
      {errors.name}
    </span>
  ) : null;
  const nameErrorProps = errors.name
    ? { "aria-describedby": "service-name-error", "aria-invalid": true }
    : {};
  const durationError = errors.duration ? (
    <span
      className="field-help is-error"
      id="service-duration-error"
      role="alert"
    >
      {errors.duration}
    </span>
  ) : null;
  const saveError = message ? (
    // Junto do botão, na faixa que fica à vista: no fim do conteúdo, a
    // mensagem ficava abaixo da tela do celular (revisão de 2026-12-25).
    <div className="directory-inline-error" role="alert">
      {message}
    </div>
  ) : null;
  const activeOption = (
    <label className="check service-active-option">
      <input
        checked={active}
        name="active"
        type="checkbox"
        onChange={(event) => setActive(event.target.checked)}
      />
      <span className="check-box" />
      <span className="service-active-copy">
        <span className="service-option-title">Serviço ativo</span>
        <span className="service-option-note">
          A IA oferece e você vê nas opções de agendamento
        </span>
      </span>
    </label>
  );

  const barTitle = edit ? (service?.name ?? "Editar serviço") : "Novo serviço";
  const screen = (
    <section
      aria-busy={refreshing || undefined}
      className={clsx(
        "directory-page is-form-page service-form-screen",
        // Durante a troca a entrada sai, para o serviço anterior poder
        // esmaecer se o novo demorar.
        refreshing
          ? "is-refreshing"
          : service && enterId === service.id && "is-entering",
      )}
    >
      <PushedBar
        backHref="/servicos"
        backIcon={reviewMode ? "chevron-left" : "x"}
        backLabel="Voltar para serviços"
        hideBackWide={reviewMode}
        subtitle={edit && dirty ? "alterações não salvas" : undefined}
        // Arrastar da borda não passa pela confirmação de saída.
        swipeBack={reviewMode && !dirty}
        title={barTitle}
      />
      <div className="service-form-body">
        {failure ? (
          <DirectoryState
            actionHref="/servicos"
            actionLabel="Voltar para serviços"
            description={failure}
            error
            title="Serviço indisponível"
          />
        ) : !catalog || (edit && !service) ? (
          // Ao lado da lista o editor fica vazio até o serviço chegar, sem
          // esqueleto; a tela empurrada do celular mantém o seu.
          wide ? null : (
            <div className="directory-loading-shell" aria-busy="true">
              <div className="directory-loading-row">
                <span className="skeleton directory-loading-avatar" />
                <span className="directory-loading-copy">
                  <span className="skeleton skeleton-title" />
                  <span className="skeleton skeleton-line" />
                </span>
                <span className="skeleton skeleton-line" />
                <span className="skeleton skeleton-line" />
              </div>
            </div>
          )
        ) : !catalog.editable ? (
          <DirectoryState
            actionHref="/servicos"
            actionLabel="Voltar para serviços"
            description="Serviços desta fonte ficam somente para consulta na Avenly."
            title="Edição gerenciada no Minha Agenda"
          />
        ) : reviewMode ? (
          <form
            className="directory-form-card service-form-review"
            key={service?.id ?? "new"}
            noValidate
            ref={formRef}
            onChange={() => setDirty(true)}
            onSubmit={(event) => void submit(event)}
          >
            <div className="service-essentials service-review-body">
              <div className="service-review-warning">
                <svg
                  aria-hidden="true"
                  fill="none"
                  height="20"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.75"
                  viewBox="0 0 24 24"
                  width="20"
                >
                  <path d="M12 4 21 20H3z" />
                  <path d="M12 10v4M12 17v.5" />
                </svg>
                <div className="service-review-warning-copy">
                  <span className="service-review-warning-title">
                    Falta a duração
                  </span>
                  <span className="service-review-warning-text">
                    {service?.reviewOrigin === "IMPORT"
                      ? "Este serviço veio do Minha Agenda sem esse dado. Sem duração, a IA não consegue oferecer horários para ele."
                      : "Este serviço foi salvo sem esse dado. Sem duração, a IA não consegue oferecer horários para ele."}
                  </span>
                </div>
              </div>
              <label className={clsx("field", errors.name && "field-error")}>
                <span className="service-field-label">Nome</span>
                <input
                  className="input"
                  maxLength={200}
                  name="name"
                  required
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setFieldError("name", null);
                  }}
                  {...nameErrorProps}
                />
                {nameError}
              </label>
              <div
                className={clsx(
                  "field service-duration-field",
                  errors.duration && "field-error",
                )}
              >
                <label
                  className="service-field-label service-review-duration-label"
                  htmlFor="service-duration"
                >
                  Duração · quanto tempo leva, em média?
                </label>
                <div className="service-duration-row">
                  <span className="service-duration-control">
                    <button
                      aria-label="Diminuir duração"
                      className="btn btn-tertiary service-duration-step"
                      type="button"
                      onClick={decrementDuration}
                    >
                      −
                    </button>
                    <span className="service-duration-value">
                      <input
                        aria-describedby={
                          errors.duration ? "service-duration-error" : undefined
                        }
                        aria-invalid={errors.duration ? true : undefined}
                        aria-label="Duração (minutos)"
                        autoFocus
                        className="service-duration-input"
                        id="service-duration"
                        min={1}
                        name="duration"
                        placeholder="-"
                        step={1}
                        type="number"
                        value={durationValue}
                        onChange={(event) => changeDuration(event.target.value)}
                      />
                      <span
                        aria-hidden="true"
                        className="service-duration-unit"
                      >
                        min
                      </span>
                    </span>
                    <button
                      aria-label="Aumentar duração"
                      className="btn btn-tertiary service-duration-step"
                      type="button"
                      onClick={incrementDuration}
                    >
                      +
                    </button>
                  </span>
                  <span
                    aria-label="Atalhos de duração"
                    className="service-duration-shortcuts"
                    role="group"
                  >
                    {[20, 30, 45].map((minutes) => (
                      <button
                        aria-pressed={durationValue === String(minutes)}
                        className="btn btn-tertiary service-duration-shortcut"
                        key={minutes}
                        type="button"
                        onClick={() => changeDuration(String(minutes))}
                      >
                        {minutes}
                      </button>
                    ))}
                  </span>
                </div>
                {durationError}
              </div>
              <fieldset className="directory-fieldset service-price-field">
                <legend>Preço</legend>
                <div
                  className={
                    priceError
                      ? "service-price-compact field-error"
                      : "service-price-compact"
                  }
                >
                  <button
                    aria-expanded={priceSheetOpen}
                    aria-haspopup="dialog"
                    aria-label={`Tipo de preço: ${priceTypeLabel}`}
                    className="service-price-type-toggle"
                    type="button"
                    onClick={() => setPriceSheetOpen(true)}
                  >
                    {priceTypeLabel}
                    {priceRequiresValue(priceType) && (
                      <span className="service-price-currency"> · R$</span>
                    )}
                  </button>
                  {priceRequiresValue(priceType) && priceInput}
                </div>
                {priceRequiresValue(priceType) && priceHelp}
                {showImportPriceNote && (
                  <span
                    className="service-review-note"
                    id="service-price-import-note"
                  >
                    Veio preenchido da importação. Confira se continua certo.
                  </span>
                )}
              </fieldset>
              {priceSheet}
              <h2 className="sr-only">Mais opções</h2>
              <div className="service-options service-review-options">
                {colorOption}
                {service && !service.active && activeOption}
              </div>
            </div>
            <div className="directory-form-footer service-form-cta is-review">
              {saveError}
              <button
                aria-describedby={
                  durationReady ? undefined : "service-review-cta-help"
                }
                className="btn btn-primary"
                disabled={busy || !durationReady}
                type="submit"
              >
                {busy
                  ? "Salvando..."
                  : active
                    ? "Salvar e liberar para a IA"
                    : "Salvar alterações"}
              </button>
              {!durationReady && (
                <span
                  className="service-review-cta-help"
                  id="service-review-cta-help"
                >
                  O botão ativa quando a duração for informada.
                </span>
              )}
            </div>
          </form>
        ) : (
          <form
            className={
              edit
                ? "directory-form-card service-form-edit"
                : "directory-form-card service-form-split"
            }
            key={service?.id ?? "new"}
            noValidate
            ref={formRef}
            onChange={() => setDirty(true)}
            onSubmit={(event) => void submit(event)}
          >
            {edit && (
              <button
                aria-controls="service-essentials"
                aria-expanded={essentialsOpen}
                className="service-summary-row"
                type="button"
                onClick={() => setEssentialsOpen((open) => !open)}
              >
                <span className="service-summary-label">
                  Nome, duração e preço
                </span>
                <span className="service-summary-value">{summary}</span>
              </button>
            )}
            <div
              className="directory-form-grid service-essentials"
              hidden={edit && !essentialsOpen}
              id="service-essentials"
            >
              <label
                className={clsx("field is-wide", errors.name && "field-error")}
              >
                <span className="service-field-label">Nome</span>
                <input
                  className="input"
                  maxLength={200}
                  name="name"
                  required
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setFieldError("name", null);
                  }}
                  {...nameErrorProps}
                />
                {nameError}
              </label>
              <div className="service-duration-price">
                <div
                  className={clsx(
                    "field service-duration-field",
                    errors.duration && "field-error",
                  )}
                >
                  <label
                    className="service-field-label"
                    htmlFor="service-duration"
                  >
                    Duração
                  </label>
                  <div className="service-duration-row">
                    <span className="service-duration-control">
                      <button
                        aria-label="Diminuir duração"
                        className="btn btn-tertiary service-duration-step"
                        type="button"
                        onClick={decrementDuration}
                      >
                        −
                      </button>
                      <span className="service-duration-value">
                        <input
                          aria-describedby={
                            errors.duration
                              ? "service-duration-error"
                              : "service-duration-help"
                          }
                          aria-invalid={errors.duration ? true : undefined}
                          aria-label="Duração (minutos)"
                          className="service-duration-input"
                          id="service-duration"
                          min={1}
                          name="duration"
                          placeholder="Ex.: 45"
                          step={1}
                          type="number"
                          value={durationValue}
                          onChange={(event) =>
                            changeDuration(event.target.value)
                          }
                        />
                        <span
                          aria-hidden="true"
                          className="service-duration-unit"
                        >
                          min
                        </span>
                      </span>
                      <button
                        aria-label="Aumentar duração"
                        className="btn btn-tertiary service-duration-step"
                        type="button"
                        onClick={incrementDuration}
                      >
                        +
                      </button>
                    </span>
                    {!edit && (
                      <span
                        aria-label="Atalhos de duração"
                        className="service-duration-shortcuts"
                        role="group"
                      >
                        {[30, 60, 90].map((minutes) => (
                          <button
                            aria-pressed={durationValue === String(minutes)}
                            className="btn btn-tertiary service-duration-shortcut"
                            key={minutes}
                            type="button"
                            onClick={() => changeDuration(String(minutes))}
                          >
                            {minutes}
                          </button>
                        ))}
                      </span>
                    )}
                  </div>
                  {durationError}
                  {dirty && !errors.duration && durationValue === "" && (
                    <span aria-hidden="true" className="field-help">
                      Sem duração, a IA não oferece este serviço.
                    </span>
                  )}
                  <span className="sr-only" id="service-duration-help">
                    Deixe em branco quando ainda não for possível informar a
                    duração. Isso mantém o serviço pendente de revisão, em vez
                    de inventar um valor.
                  </span>
                </div>
                <fieldset className="directory-fieldset service-price-field">
                  <legend>Preço</legend>
                  {edit ? (
                    <div
                      className={
                        priceError
                          ? "service-price-compact field-error"
                          : "service-price-compact"
                      }
                    >
                      <button
                        aria-expanded={priceSheetOpen}
                        aria-haspopup="dialog"
                        aria-label={`Tipo de preço: ${priceTypeLabel}`}
                        className="service-price-type-toggle"
                        type="button"
                        onClick={() => setPriceSheetOpen(true)}
                      >
                        {priceTypeLabel}
                        {priceRequiresValue(priceType) ? " ·" : ""}
                      </button>
                      {priceRequiresValue(priceType) && priceInput}
                    </div>
                  ) : (
                    <>
                      {priceTypeControl}
                      {priceRequiresValue(priceType) && (
                        <div
                          className={
                            priceError
                              ? "service-price-value field-error"
                              : "service-price-value"
                          }
                        >
                          {priceInput}
                        </div>
                      )}
                    </>
                  )}
                  {priceRequiresValue(priceType) && priceHelp}
                  {!edit && preview && (
                    <span className="service-ai-says">
                      A IA responde: “{preview}”
                    </span>
                  )}
                </fieldset>
              </div>
              {edit && priceSheet}
            </div>

            <h2 className={edit ? "sr-only" : "service-options-heading"}>
              Mais opções
            </h2>
            <div className="service-options">
              {colorOption}

              <OptionRow
                id="description"
                open={openOptions.has("description")}
                title="Descrição"
                value={descriptionText}
                onToggle={() => toggleOption("description")}
              >
                <textarea
                  aria-describedby="service-description-limit"
                  aria-label="Descrição (opcional)"
                  className="input"
                  maxLength={DESCRIPTION_MAX_LENGTH}
                  name="description"
                  placeholder="Detalhes que ajudam a explicar o serviço."
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
                <span
                  className="service-option-help"
                  id="service-description-limit"
                >
                  A IA usa para explicar o serviço. Até{" "}
                  {DESCRIPTION_MAX_LENGTH.toLocaleString("pt-BR")} letras.
                </span>
              </OptionRow>

              <OptionRow
                id="recurrence"
                open={openOptions.has("recurrence")}
                title="Recorrência"
                value={recurrenceText}
                valueAction={{
                  expanded: recurrenceSheetOpen,
                  onClick: () => setRecurrenceSheetOpen(true),
                }}
                onToggle={() => toggleOption("recurrence")}
              >
                {recurrenceSheetOpen && (
                  <ServiceRecurrenceSheet
                    initialDays={
                      recurrenceValue === "" ? null : Number(recurrenceValue)
                    }
                    onClose={closeRecurrenceSheet}
                    onSave={(days) => {
                      setDirty(true);
                      setRecurrenceValue(days === null ? "" : String(days));
                      setRecurrenceSheetOpen(false);
                    }}
                  />
                )}
                <span className="service-option-note">
                  Referência para a IA quando a cliente pedir “as próximas”.
                  Nunca marca sozinha.
                </span>
              </OptionRow>

              <OptionRow
                error={Boolean(errors.buffers)}
                id="buffers"
                open={openOptions.has("buffers")}
                title="Intervalo antes e depois"
                value={buffersText}
                onToggle={() => toggleOption("buffers")}
              >
                <div className="service-buffers">
                  {bufferFields.map((field) => (
                    <div
                      className={clsx(
                        "service-buffer",
                        bufferProblem(buffers[field.name]) && "field-error",
                      )}
                      key={field.name}
                    >
                      <span aria-hidden="true" className="service-buffer-label">
                        {field.short}
                      </span>
                      <span className="service-buffer-stepper">
                        <button
                          aria-label={`Diminuir ${field.label.toLowerCase()}`}
                          className="service-buffer-step"
                          type="button"
                          onClick={() => stepBuffer(field.name, -5)}
                        >
                          −
                        </button>
                        <input
                          aria-describedby={
                            errors.buffers ? "service-buffers-error" : undefined
                          }
                          aria-invalid={
                            errors.buffers && bufferProblem(buffers[field.name])
                              ? true
                              : undefined
                          }
                          aria-label={`${field.label} (minutos)`}
                          className="service-buffer-input"
                          min={0}
                          name={field.name}
                          step={5}
                          type="number"
                          value={buffers[field.name]}
                          onChange={(event) =>
                            changeBuffer(field.name, event.target.value)
                          }
                        />
                        <button
                          aria-label={`Aumentar ${field.label.toLowerCase()}`}
                          className="service-buffer-step is-increase"
                          type="button"
                          onClick={() => stepBuffer(field.name, 5)}
                        >
                          +
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
                {errors.buffers && (
                  <span
                    className="field-help is-error"
                    id="service-buffers-error"
                    role="alert"
                  >
                    {errors.buffers}
                  </span>
                )}
                <span className="service-option-note">
                  Minutos que ficam ocupados na agenda para preparar ou limpar.
                  Entre serviços do mesmo atendimento, não se somam.
                </span>
              </OptionRow>

              <OptionRow
                aside="· só ela lê"
                id="instruction"
                open={openOptions.has("instruction")}
                title="Instruções para a IA"
                value={instructionText}
                onToggle={() => toggleOption("instruction")}
              >
                <textarea
                  aria-label="Instruções para a IA"
                  className="input service-instruction-input"
                  disabled={aiInstructionReadError}
                  maxLength={2000}
                  name="aiInstruction"
                  placeholder="Não faço coloração em cabelo com henna. Se a cliente mencionar henna, peça para falar comigo antes de marcar."
                  value={aiInstructionValue}
                  onChange={(event) =>
                    setAiInstructionValue(event.target.value)
                  }
                />
                <span
                  className="service-option-help"
                  role={aiInstructionReadError ? "alert" : undefined}
                >
                  {aiInstructionReadError
                    ? "Não foi possível carregar as instruções para a IA agora. Você ainda pode salvar o serviço."
                    : "Nunca é enviado ao cliente. A IA usa para decidir o que responder ou quando chamar você."}
                </span>
              </OptionRow>

              {loyaltyAccess && (
                <label className="check service-active-option">
                  <input
                    checked={discreet}
                    name="discreet"
                    onChange={(event) => setDiscreet(event.target.checked)}
                    type="checkbox"
                  />
                  <span className="check-box" />
                  <span className="service-active-copy">
                    <span className="service-option-title">
                      Esconder o nome na área da cliente
                    </span>
                    <span className="service-option-note">
                      Na página dela aparece só “Atendimento”
                    </span>
                  </span>
                </label>
              )}
              {edit && activeOption}
            </div>

            <div className="directory-form-footer service-form-cta">
              {saveError}
              <button className="btn btn-primary" disabled={busy} type="submit">
                {busy
                  ? "Salvando..."
                  : edit
                    ? "Salvar alterações"
                    : "Salvar serviço"}
              </button>
            </div>
          </form>
        )}
      </div>
      {guard.dialog}
    </section>
  );

  return (
    <ListDetailLayout
      detail={screen}
      list={<ServiceListPanel openId={edit ? serviceId : undefined} />}
      listLabel="Serviços"
      split={wide}
    />
  );
}
