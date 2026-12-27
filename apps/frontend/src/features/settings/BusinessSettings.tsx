"use client";

import Link from "next/link";
import {
  type FormEvent,
  type Ref,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import type { BusinessModality, SettingsState } from "@/data";
import {
  BUSINESS_MODALITY_OPTIONS,
  FREQUENT_BUSINESS_SEGMENTS,
} from "@/features/onboarding/blocks/business";
import { applyInlineValidation } from "@/features/onboarding/blocks/shared";
import { Icon } from "@/shared/icons/Icon";
import { PushedBar } from "@/shared/layout/PushedBar";
import {
  getProductServices,
  useProductRuntime,
} from "@/shared/runtime/ProductRuntime";
import { useLeaveGuard } from "@/shared/runtime/useLeaveGuard";
import {
  type AddressDraft,
  addressDraftFrom,
  AddressFields,
  addressPartsFromDraft,
  EMPTY_ADDRESS_DRAFT,
} from "@/shared/ui/AddressFields";
import { Dialog } from "@/shared/ui/Dialog";
import { showToast } from "@/shared/ui/toastBus";

import { timezoneChangeEffect, timezoneOptions } from "./timezones";

type Business = SettingsState["business"];

/** Textos opcionais, cada um com a sua linha no resumo. */
const DETAIL_FIELDS = [
  {
    field: "directions",
    label: "Como chegar",
    help: "Um ponto de referência ou o ônibus e metrô mais perto.",
    example: "Ex.: ao lado da padaria, a 5 minutos do metrô.",
  },
  {
    field: "parking",
    label: "Estacionamento",
    help: "Onde a cliente pode deixar o carro e se é pago.",
    example: "Ex.: vaga gratuita na rua de trás.",
  },
  {
    field: "accessibility",
    label: "Acessibilidade",
    help: "Escada, elevador, rampa ou banheiro adaptado.",
    example: "Ex.: entrada com rampa, sem degraus.",
  },
  {
    field: "paymentMethods",
    label: "Formas e parcelamento",
    help: "O que você aceita e em quantas vezes divide.",
    example: "Ex.: Pix, dinheiro e cartão em até 3x sem juros.",
  },
  {
    field: "instagram",
    label: "Instagram",
    help: "O nome do seu perfil, com ou sem @.",
    example: "Ex.: @studioflores",
  },
] as const;
type DetailField = (typeof DETAIL_FIELDS)[number]["field"];

type BusinessForm = Record<DetailField, string> & {
  address: AddressDraft;
  category: string;
  modalities: BusinessModality[];
  name: string;
  timezone: string;
};

/** A parte do formulário que cada linha do resumo abre. */
type EditTarget =
  | "address"
  | "category"
  | DetailField
  | "modalities"
  | "name";

/** O campo da linha tocada: a opção já escolhida, ou o primeiro controle. */
function fieldOf(
  form: HTMLFormElement | null,
  target: EditTarget,
): HTMLElement | null {
  const field = form?.querySelector(`[data-edit="${target}"]`);
  return (
    field?.querySelector<HTMLElement>('[aria-pressed="true"]') ??
    field?.querySelector<HTMLElement>("input, textarea, button") ??
    null
  );
}

// Os mesmos tetos do servidor (`PATCH /v1/settings/business`).
const NAME_MAX_LENGTH = 160;
const SEGMENT_MAX_LENGTH = 120;
const DETAIL_MAX_LENGTH = 300;
// `@nome`, `nome` ou o link do perfil, como o servidor aceita.
const INSTAGRAM_PATTERN =
  "\\s*(@|(https?://)?(www\\.)?instagram\\.com/)?[A-Za-z0-9._]{0,30}/?([?#]\\S*)?\\s*";

const PENDING_PROJECTION_COPY =
  "Seus dados foram salvos, mas a IA ainda não recebeu a mudança. Por enquanto ela responde com os dados anteriores.";

function formFrom(business: Business): BusinessForm {
  return {
    address: addressDraftFrom(business?.addressParts),
    accessibility: business?.accessibility ?? "",
    category: business?.category ?? "",
    directions: business?.directions ?? "",
    instagram: business?.instagram ? `@${business.instagram}` : "",
    parking: business?.parking ?? "",
    paymentMethods: business?.paymentMethods ?? "",
    modalities: business?.modalities ?? [],
    name: business?.name ?? "",
    timezone: business?.timezone ?? "America/Sao_Paulo",
  };
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * O que a pessoa mudou sobre o que está gravado agora. A gravação leva todos os
 * campos, e uma aba aberta há tempo devolvia o nome antigo ao trocar só o
 * segmento (revisão de 2026-12-25).
 */
function mergeForm(
  form: BusinessForm,
  opened: BusinessForm,
  current: BusinessForm,
): BusinessForm {
  const details = Object.fromEntries(
    DETAIL_FIELDS.map(({ field }) => [
      field,
      form[field] === opened[field] ? current[field] : form[field],
    ]),
  ) as Record<DetailField, string>;
  return {
    ...details,
    address: same(form.address, opened.address) ? current.address : form.address,
    category:
      form.category === opened.category ? current.category : form.category,
    modalities: same(form.modalities, opened.modalities)
      ? current.modalities
      : form.modalities,
    name: form.name === opened.name ? current.name : form.name,
    timezone:
      form.timezone === opened.timezone ? current.timezone : form.timezone,
  };
}

export function BusinessSettings({
  headingLevel = "h1",
  settings,
  onSaved,
}: {
  headingLevel?: "h1" | "h2";
  settings: SettingsState;
  onSaved: (state: SettingsState) => void;
}) {
  const { refreshSession } = useProductRuntime();
  const business = settings.business;
  // O que estava gravado quando a edição abriu, para saber o que a pessoa mudou.
  const [opened, setOpened] = useState(() => formFrom(business));
  const [form, setForm] = useState(opened);
  const [customSegment, setCustomSegment] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const knowledge = useKnowledgeSummary();
  // N1 não tem formulário permanente: a linha com `›` abre o editor na própria
  // tela empurrada, no campo da linha tocada, e "Cancelar" volta às linhas sem
  // salvar nada.
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<EditTarget | null>(null);
  const segmentLabelId = useId();
  const modalitiesLabelId = useId();
  useEffect(() => {
    if (editing) {
      fieldOf(formRef.current, editing)?.focus();
      return;
    }
    if (!returnFocusRef.current) return;
    summaryRef.current
      ?.querySelector<HTMLButtonElement>(
        `button[data-target="${returnFocusRef.current}"]`,
      )
      ?.focus();
    returnFocusRef.current = null;
  }, [editing]);

  const [timezoneConfirmationOpen, setTimezoneConfirmationOpen] =
    useState(false);
  const dirty = editing !== null && !same(form, opened);
  const { dialog: leaveDialog } = useLeaveGuard(dirty, "/configuracoes");

  function openEditor(target: EditTarget) {
    // Sempre a partir do que as linhas mostram agora.
    const current = formFrom(business);
    setOpened(current);
    setForm(current);
    setCustomSegment(
      !!current.category &&
        !FREQUENT_BUSINESS_SEGMENTS.includes(current.category),
    );
    setError(null);
    setEditing(target);
  }
  function closeEditor() {
    returnFocusRef.current = editing;
    setError(null);
    setEditing(null);
  }
  function change(patch: Partial<BusinessForm>) {
    setForm((current) => ({ ...current, ...patch }));
  }

  const requiresAddress = form.modalities.includes("ON_SITE");
  // Endereço anterior aos campos separados: vale o texto gravado até a pessoa
  // começar a preencher. Antes, trocar o nome exigia redigitar o endereço.
  const storedAddressText =
    business?.address && !business.addressParts ? business.address : null;
  const keepsStoredAddress =
    storedAddressText !== null && same(form.address, EMPTY_ADDRESS_DRAFT);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    // Mesmo padrão do onboarding: o formulário é `noValidate` e cada campo
    // inválido ganha o próprio erro abaixo dele, no lugar do balão nativo.
    if (!applyInlineValidation(event.currentTarget)) return;
    if (form.modalities.length === 0) {
      setError("Escolha ao menos uma modalidade de atendimento.");
      return;
    }
    if (form.timezone !== opened.timezone) {
      setTimezoneConfirmationOpen(true);
      return;
    }
    await persist();
  }
  async function persist() {
    setBusy(true);
    setError(null);
    try {
      const services = getProductServices();
      const latest = await services.settings.get();
      const next = mergeForm(form, opened, formFrom(latest.business));
      const sendsAddress =
        next.modalities.includes("ON_SITE") &&
        !same(next.address, EMPTY_ADDRESS_DRAFT);
      onSaved(
        await services.settings.updateBusiness({
          ...(sendsAddress
            ? { addressParts: addressPartsFromDraft(next.address) }
            : {}),
          category: next.category.trim(),
          modalities: next.modalities,
          name: next.name.trim(),
          timezone: next.timezone,
          // Só o que a pessoa trocou: o resto o servidor preserva.
          ...Object.fromEntries(
            DETAIL_FIELDS.filter(
              ({ field }) => form[field] !== opened[field],
            ).map(({ field }) => [field, form[field].trim()]),
          ),
        }),
      );
      await refreshSession();
      setTimezoneConfirmationOpen(false);
      showToast("Dados do negócio salvos.");
      closeEditor();
    } catch {
      setError(
        "Não foi possível salvar. O que você mudou continua aqui; tente de novo.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="settings-page business-screen">
      <PushedBar
        backHref="/configuracoes"
        backLabel="Voltar para configurações"
        headingLevel={headingLevel}
        hideBackWide
        title="Negócio"
      />
      {business?.contextProjectionStatus === "PENDING" && (
        <div className="onboarding-note is-important" role="status">
          <Icon name="info" />
          <span>{PENDING_PROJECTION_COPY}</span>
        </div>
      )}
      {!editing && (
        <BusinessSummary
          knowledge={knowledge}
          ref={summaryRef}
          settings={settings}
          onEdit={openEditor}
        />
      )}
      {editing && (
        <form
          aria-label="Editar dados do negócio"
          className="business-form"
          id="business-form"
          noValidate
          ref={formRef}
          onSubmit={(event) => void save(event)}
        >
          <div className="settings-form-grid">
            <label className="field is-wide" data-edit="name">
              <span className="label">Nome do negócio</span>
              <input
                className="input"
                data-error-message="Informe o nome do negócio, com pelo menos 2 letras."
                maxLength={NAME_MAX_LENGTH}
                minLength={2}
                // `required` sozinho não barra um nome só de espaços.
                pattern="\s*\S.*\S\s*"
                required
                value={form.name}
                onChange={(event) => change({ name: event.target.value })}
              />
            </label>
            <div className="field is-wide" data-edit="category">
              <span className="label" id={segmentLabelId}>
                Qual é o seu segmento?
              </span>
              <div
                aria-labelledby={segmentLabelId}
                className="chip-row segment-chip-row"
                role="group"
              >
                {FREQUENT_BUSINESS_SEGMENTS.map((segment) => {
                  const pressed = !customSegment && form.category === segment;
                  return (
                    <button
                      aria-pressed={pressed}
                      className={`chip${pressed ? " is-active" : ""}`}
                      key={segment}
                      type="button"
                      onClick={() => {
                        setCustomSegment(false);
                        change({ category: segment });
                      }}
                    >
                      {pressed && <Icon name="check" />}
                      {segment}
                    </button>
                  );
                })}
                <button
                  aria-pressed={customSegment}
                  className={`chip${customSegment ? " is-active" : ""}`}
                  type="button"
                  onClick={() => {
                    if (customSegment) return;
                    setCustomSegment(true);
                    change({ category: "" });
                  }}
                >
                  {customSegment && <Icon name="check" />}
                  Outro
                </button>
              </div>
              {customSegment && (
                <input
                  aria-label="Qual é o seu segmento?"
                  className="input"
                  data-error-message="Digite seu segmento."
                  maxLength={SEGMENT_MAX_LENGTH}
                  pattern=".*\S.*"
                  required
                  placeholder="Qual é o seu segmento?"
                  value={form.category}
                  onChange={(event) => change({ category: event.target.value })}
                />
              )}
            </div>
            <div className="field is-wide" data-edit="modalities">
              <span className="label" id={modalitiesLabelId}>
                Modalidade de atendimento
              </span>
              <div
                aria-labelledby={modalitiesLabelId}
                className="choice-grid"
                role="group"
              >
                {BUSINESS_MODALITY_OPTIONS.map((option) => {
                  const selected = form.modalities.includes(option.value);
                  return (
                    <label
                      className={`choice-card${selected ? " is-selected" : ""}`}
                      key={option.value}
                    >
                      <input
                        checked={selected}
                        className="sr-only"
                        type="checkbox"
                        onChange={(event) =>
                          change({
                            modalities: event.target.checked
                              ? [...form.modalities, option.value]
                              : form.modalities.filter(
                                  (item) => item !== option.value,
                                ),
                          })
                        }
                      />
                      <h3>{option.title}</h3>
                      <p>{option.copy}</p>
                    </label>
                  );
                })}
              </div>
            </div>
            {requiresAddress && (
              <fieldset
                className="field is-wide address-fieldset"
                data-edit="address"
              >
                <legend className="label">Endereço do seu espaço</legend>
                {storedAddressText && (
                  <p className="field-help">
                    Endereço salvo: {storedAddressText}. Preencha abaixo só se
                    quiser trocar.
                  </p>
                )}
                <AddressFields
                  required={!keepsStoredAddress}
                  value={form.address}
                  onChange={(updater) =>
                    setForm((current) => ({
                      ...current,
                      address: updater(current.address),
                    }))
                  }
                />
              </fieldset>
            )}
            {DETAIL_FIELDS.map(({ field, label, help, example }) => (
              <label className="field is-wide" data-edit={field} key={field}>
                <span className="label">{label}</span>
                {field === "instagram" ? (
                  <input
                    autoCapitalize="none"
                    autoCorrect="off"
                    className="input"
                    data-error-message="Use só o nome do perfil: letras, números, ponto e _."
                    maxLength={200}
                    pattern={INSTAGRAM_PATTERN}
                    placeholder={example}
                    value={form[field]}
                    onChange={(event) =>
                      change({ [field]: event.target.value })
                    }
                  />
                ) : (
                  <textarea
                    className="input"
                    maxLength={DETAIL_MAX_LENGTH}
                    placeholder={example}
                    rows={3}
                    value={form[field]}
                    onChange={(event) =>
                      change({ [field]: event.target.value })
                    }
                  />
                )}
                <span className="field-help">{help}</span>
              </label>
            ))}
            <label className="field is-wide">
              <span className="label">Fuso horário</span>
              <span className="input-wrap">
                <select
                  className="select"
                  value={form.timezone}
                  onChange={(event) => change({ timezone: event.target.value })}
                >
                  {timezoneOptions(opened.timezone).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <span className="select-icon">
                  <Icon name="chevron-down" />
                </span>
              </span>
              <span className="field-help">
                Trocar muda a hora que aparece nos atendimentos já marcados.
              </span>
            </label>
          </div>
          {error && !timezoneConfirmationOpen && (
            <p className="field-help is-error" role="alert">
              {error}
            </p>
          )}
          <div className="settings-form-actions">
            <button
              className="btn btn-secondary"
              disabled={busy}
              type="button"
              onClick={closeEditor}
            >
              Cancelar
            </button>
            <button className="btn btn-primary" disabled={busy} type="submit">
              {busy ? "Salvando..." : "Salvar alterações"}
            </button>
          </div>
        </form>
      )}
      <Dialog
        eyebrow="Revisão necessária"
        onClose={() => setTimezoneConfirmationOpen(false)}
        open={timezoneConfirmationOpen}
        title="Alterar fuso horário?"
      >
        <p className="settings-modal-copy">
          {timezoneChangeEffect(opened.timezone, form.timezone)}
        </p>
        {error && (
          <p className="field-help is-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button
            className="btn btn-secondary"
            disabled={busy}
            type="button"
            onClick={() => setTimezoneConfirmationOpen(false)}
          >
            Manter fuso atual
          </button>
          <button
            className="btn btn-primary"
            disabled={busy}
            type="button"
            onClick={() => void persist()}
          >
            {busy ? "Salvando..." : "Alterar fuso"}
          </button>
        </div>
      </Dialog>
      {leaveDialog}
    </section>
  );
}

type SummaryRow = {
  /** O que a linha abre no editor; sem isso ela é só leitura. */
  edits?: EditTarget;
  /** A linha leva a outra rota. */
  href?: string;
  label: string;
  /** `undefined`: ainda sem leitura, a linha fica sem segunda linha. */
  value?: string | null;
};

const NOT_INFORMED = "Não informado";
const OTHER_INFO_PREVIEW_LENGTH = 120;

/** `undefined` enquanto a leitura carrega ou falha; `null` quando lida e vazia. */
type KnowledgeSummary = {
  faq: string | null | undefined;
  otherInfo: string | null | undefined;
};

function useKnowledgeSummary(): KnowledgeSummary {
  const [summary, setSummary] = useState<KnowledgeSummary>({
    faq: undefined,
    otherInfo: undefined,
  });
  useEffect(() => {
    const controller = new AbortController();
    const services = getProductServices();
    services.knowledge
      .list({}, controller.signal)
      .then((documents) => {
        const count = documents.filter(
          (item) => item.type !== "BUSINESS_INFO" && item.status !== "INACTIVE",
        ).length;
        setSummary((current) => ({
          ...current,
          faq: count === 0 ? null : count === 1 ? "1 item" : `${count} itens`,
        }));
      })
      .catch(() => undefined);
    services.knowledge
      .getOtherInfo(controller.signal)
      .then(({ content }) => {
        const text = content.trim().replace(/\s+/g, " ");
        setSummary((current) => ({
          ...current,
          otherInfo: text ? text.slice(0, OTHER_INFO_PREVIEW_LENGTH) : null,
        }));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return summary;
}

function BusinessSummary({
  knowledge,
  onEdit,
  ref,
  settings,
}: {
  knowledge: KnowledgeSummary;
  onEdit: (target: EditTarget) => void;
  ref: Ref<HTMLDivElement>;
  settings: SettingsState;
}) {
  const business = settings.business;
  const modalities = (business?.modalities ?? [])
    .map(
      (value) =>
        BUSINESS_MODALITY_OPTIONS.find((option) => option.value === value)
          ?.title,
    )
    .filter((title): title is string => Boolean(title));
  const saved = formFrom(business);
  const detailRow = (field: DetailField): SummaryRow => ({
    edits: field,
    label: DETAIL_FIELDS.find((item) => item.field === field)!.label,
    value: saved[field] || null,
  });
  const groups: Array<{ rows: SummaryRow[]; title: string }> = [
    {
      title: "Identidade",
      rows: [
        { edits: "name", label: "Nome", value: business?.name ?? null },
        {
          edits: "category",
          label: "Segmento",
          value: business?.category ?? null,
        },
        {
          edits: "modalities",
          label: "Onde você atende",
          value: modalities.length > 0 ? modalities.join(", ") : null,
        },
      ],
    },
    {
      title: "Endereço e chegada",
      rows: [
        // Sem "Local próprio" o formulário não tem os campos de endereço.
        {
          edits: business?.modalities?.includes("ON_SITE")
            ? "address"
            : "modalities",
          label: "Endereço",
          value: business?.address ?? null },
        detailRow("directions"),
        detailRow("parking"),
        detailRow("accessibility"),
      ],
    },
    {
      title: "Pagamento",
      rows: [detailRow("paymentMethods")],
    },
    { title: "Presença", rows: [detailRow("instagram")] },
    {
      title: "O que a IA sabe responder",
      rows: [
        {
          href: "/configuracoes/negocio/perguntas-frequentes",
          label: "Perguntas frequentes",
          value: knowledge.faq,
        },
        {
          href: "/configuracoes/negocio/perguntas-frequentes#outras-informacoes",
          label: "Outras informações",
          value: knowledge.otherInfo,
        },
      ],
    },
  ];
  return (
    <div className="business-summary" ref={ref}>
      {groups.map((group) => (
        <section className="business-group" key={group.title}>
          <h2 className="business-group-title">{group.title}</h2>
          {group.rows.map((row) => {
            const content = (
              <>
                <span className="business-row-label">{row.label}</span>
                <span
                  className={
                    row.value === null
                      ? "business-row-value is-empty"
                      : "business-row-value"
                  }
                >
                  {row.value !== undefined && (
                    <span className="business-row-text">
                      {row.value ?? NOT_INFORMED}
                    </span>
                  )}
                  {(row.edits || row.href) && <Icon name="chevron-right" />}
                </span>
              </>
            );
            if (row.href) {
              return (
                <Link className="business-row" href={row.href} key={row.label}>
                  {content}
                </Link>
              );
            }
            const { edits } = row;
            return edits ? (
              <button
                className="business-row"
                data-target={edits}
                key={row.label}
                type="button"
                onClick={() => onEdit(edits)}
              >
                {content}
              </button>
            ) : (
              <div className="business-row" key={row.label}>
                {content}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
