"use client";

import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import {
  BffHttpError,
  KNOWLEDGE_CONTENT_MAX_LENGTH,
  KNOWLEDGE_TITLE_MAX_LENGTH,
  type KnowledgeDocument,
  type KnowledgeDocumentType,
  type Service,
} from "@/data";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { searchText } from "@/shared/searchText";
import { Dialog } from "@/shared/ui/Dialog";
import { showToast } from "@/shared/ui/toastBus";

export const KNOWLEDGE_TYPE_LABELS: Record<KnowledgeDocumentType, string> = {
  FAQ: "Pergunta frequente",
  GUIDANCE: "Orientação",
  CARE: "Cuidado",
  PROCEDURE: "Procedimento",
  BUSINESS_INFO: "Outras informações importantes",
  TEXT_POLICY: "Política",
};

/**
 * `BUSINESS_INFO` e reservado ao campo livre (`PUT /v1/knowledge/other-info`);
 * o contrato recusa esse type em POST/PUT de documento com 409
 * (`KNOWLEDGE_BUSINESS_INFO_RESERVED`), entao nunca aparece aqui.
 */
export const CREATABLE_KNOWLEDGE_TYPES: KnowledgeDocumentType[] = [
  "FAQ",
  "GUIDANCE",
  "CARE",
  "PROCEDURE",
  "TEXT_POLICY",
];

type Draft = {
  content: string;
  serviceId: string;
  title: string;
  type: KnowledgeDocumentType;
};

const contentLimit = KNOWLEDGE_CONTENT_MAX_LENGTH.toLocaleString("pt-BR");

/** Diz o tamanho em vez de cortar o texto colado em silêncio. */
export function contentTooLong(length: number): string | null {
  return length > KNOWLEDGE_CONTENT_MAX_LENGTH
    ? `O texto tem ${length.toLocaleString("pt-BR")} letras e o limite é ${contentLimit}. Encurte para salvar.`
    : null;
}

export function knowledgeSaveError(caught: unknown): string {
  if (
    caught instanceof BffHttpError &&
    caught.status === 502 &&
    upstreamCode(caught) === "KNOWLEDGE_INDEX_UNAVAILABLE"
  ) {
    return "Não deu para salvar agora. Nada foi alterado, e o que você escreveu continua aqui. Tente de novo em instantes.";
  }
  return "Não deu para salvar. O que você escreveu continua aqui; tente de novo.";
}

/**
 * Criar ou editar uma pergunta frequente. Monta ao abrir e desmonta ao fechar,
 * então erro e texto de uma tentativa anterior nunca reaparecem. Editar lê a
 * resposta gravada: antes abria em branco e trocar só a pergunta obrigava a
 * reescrever tudo (revisão de 2026-12-25).
 */
export function KnowledgeDocumentForm({
  document = null,
  existing,
  onClose,
  onDirtyChange,
  onSaved,
  services,
}: {
  document?: KnowledgeDocument | null;
  /** As perguntas da lista, para não criar uma repetida. */
  existing: KnowledgeDocument[];
  onClose: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onSaved: (document: KnowledgeDocument) => void;
  services: Service[];
}) {
  const [initial, setInitial] = useState<Draft>(() => ({
    content: "",
    serviceId: document?.serviceId ?? "",
    title: document?.title ?? "",
    type: document?.type ?? "FAQ",
  }));
  const [draft, setDraft] = useState(initial);
  const [reading, setReading] = useState<"done" | "failed" | "loading">(
    document ? "loading" : "done",
  );
  const [attempt, setAttempt] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);

  const documentId = document?.id ?? null;
  useEffect(() => {
    if (!documentId) return;
    const controller = new AbortController();
    getProductServices()
      .knowledge.get(documentId, controller.signal)
      .then(({ content }) => {
        setInitial((current) => ({ ...current, content }));
        setDraft((current) => ({ ...current, content }));
        setReading("done");
      })
      .catch(() => {
        if (!controller.signal.aborted) setReading("failed");
      });
    return () => controller.abort();
  }, [attempt, documentId]);

  const dirty =
    draft.content !== initial.content ||
    draft.serviceId !== initial.serviceId ||
    draft.title !== initial.title ||
    draft.type !== initial.type;
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  // Função estável: o `Dialog` devolve o foco ao começo quando `onClose` muda,
  // e a primeira letra digitada tiraria a pessoa do campo.
  const tryClose = useRef(() => {});
  useEffect(() => {
    tryClose.current = () => {
      if (busy) return;
      if (dirty) setDiscarding(true);
      else onClose();
    };
  }, [busy, dirty, onClose]);
  const close = useCallback(() => tryClose.current(), []);
  const keepEditing = useCallback(() => setDiscarding(false), []);

  const title = draft.title.trim();
  const content = draft.content.trim();
  const repeated = existing.some(
    (item) =>
      item.id !== documentId &&
      (item.serviceId ?? "") === draft.serviceId &&
      sameQuestion(item.title, title),
  );
  const titleError = !title
    ? "Escreva a pergunta ou o assunto."
    : repeated
      ? "Você já tem essa pergunta. Edite a que está na lista."
      : null;
  const contentError = !content
    ? "Escreva a resposta."
    : contentTooLong(content.length);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (reading !== "done" || titleError || contentError) return;
    setBusy(true);
    setError(null);
    try {
      const saved = document
        ? await getProductServices().knowledge.edit(document.id, {
            title,
            serviceId: draft.serviceId || null,
            chunks: [{ content }],
          })
        : await getProductServices().knowledge.create({
            type: draft.type,
            serviceId: draft.serviceId || undefined,
            title,
            chunks: [{ content }],
          });
      showToast(document ? "Resposta salva." : "Pergunta adicionada.");
      onSaved(saved);
    } catch (caught: unknown) {
      setError(knowledgeSaveError(caught));
      setBusy(false);
    }
  }

  if (discarding) {
    return (
      <Dialog
        key="descartar"
        onClose={keepEditing}
        open
        title="Descartar o que você escreveu?"
      >
        <p className="settings-modal-copy">
          O que você mudou aqui ainda não foi salvo.
        </p>
        <div className="modal-actions">
          <button
            className="btn btn-secondary"
            type="button"
            onClick={keepEditing}
          >
            Continuar editando
          </button>
          <button className="btn btn-danger" type="button" onClick={onClose}>
            Descartar
          </button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      key="formulario"
      onClose={close}
      open
      title={document ? `Editar "${document.title}"` : "Nova pergunta"}
    >
      <form
        className="settings-form-grid"
        noValidate
        onSubmit={(event) => void submit(event)}
      >
        {document ? (
          <div className="field">
            <span className="label">Tipo</span>
            <p className="settings-modal-copy">
              {KNOWLEDGE_TYPE_LABELS[document.type]}
            </p>
          </div>
        ) : (
          <label className="field">
            <span className="label">Tipo</span>
            <select
              className="select"
              value={draft.type}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  type: event.target.value as KnowledgeDocumentType,
                })
              }
            >
              {CREATABLE_KNOWLEDGE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {KNOWLEDGE_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </label>
        )}
        <Field
          label="Vale para"
          help={
            draft.serviceId
              ? "A IA usa esta resposta quando a cliente já escolheu esse serviço na conversa."
              : null
          }
        >
          {(field) => (
            <select
              {...field}
              className="select"
              value={draft.serviceId}
              onChange={(event) =>
                setDraft({ ...draft, serviceId: event.target.value })
              }
            >
              <option value="">Todos os serviços</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field
          error={submitted ? titleError : null}
          label="Pergunta ou assunto"
          wide
        >
          {(field) => (
            <input
              {...field}
              className="input"
              maxLength={KNOWLEDGE_TITLE_MAX_LENGTH}
              placeholder="Ex.: Vocês aceitam cartão?"
              type="text"
              value={draft.title}
              onChange={(event) =>
                setDraft({ ...draft, title: event.target.value })
              }
            />
          )}
        </Field>
        <Field
          error={submitted && reading === "done" ? contentError : null}
          label="Resposta"
          wide
        >
          {(field) => (
            <textarea
              {...field}
              aria-busy={reading === "loading" || undefined}
              className="input"
              placeholder={
                reading === "loading"
                  ? "Carregando a resposta..."
                  : "Escreva como você responderia para a cliente."
              }
              readOnly={reading !== "done"}
              rows={6}
              value={draft.content}
              onChange={(event) =>
                setDraft({ ...draft, content: event.target.value })
              }
            />
          )}
        </Field>
        {reading === "failed" && (
          <div className="settings-inline-message is-wide" role="alert">
            <p>Não deu para abrir a resposta salva.</p>
            <button
              className="btn btn-tertiary"
              type="button"
              onClick={() => {
                setReading("loading");
                setAttempt((value) => value + 1);
              }}
            >
              Tentar novamente
            </button>
          </div>
        )}
        {error && (
          <p className="field-help is-error is-wide" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions is-wide">
          <button
            className="btn btn-secondary"
            disabled={busy}
            type="button"
            onClick={close}
          >
            Cancelar
          </button>
          <button
            className="btn btn-primary"
            disabled={busy || reading !== "done"}
            type="submit"
          >
            {busy ? "Salvando..." : document ? "Salvar" : "Adicionar"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Rótulo, campo e erro ligados por id, com o erro anunciado. */
function Field({
  children,
  error = null,
  help = null,
  label,
  wide = false,
}: {
  children: (field: {
    "aria-describedby": string | undefined;
    "aria-invalid": true | undefined;
    id: string;
  }) => ReactNode;
  error?: string | null;
  help?: string | null;
  label: string;
  wide?: boolean;
}) {
  const id = useId();
  const note = error ?? help;
  return (
    <div
      className={`field${wide ? " is-wide" : ""}${error ? " field-error" : ""}`}
    >
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {children({
        "aria-describedby": note ? `${id}-note` : undefined,
        "aria-invalid": error ? true : undefined,
        id,
      })}
      {note && (
        <span
          className="field-help"
          id={`${id}-note`}
          role={error ? "alert" : undefined}
        >
          {note}
        </span>
      )}
    </div>
  );
}

/** "Aceitam cartão" e "aceitam cartao?" são a mesma pergunta. */
function sameQuestion(a: string, b: string): boolean {
  const plain = (value: string) =>
    searchText(value)
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  return plain(a) === plain(b);
}

function upstreamCode(error: BffHttpError): string | undefined {
  const details = error.details;
  if (!details || typeof details !== "object") return undefined;
  const value = (details as { upstreamCode?: unknown }).upstreamCode;
  return typeof value === "string" ? value : undefined;
}
