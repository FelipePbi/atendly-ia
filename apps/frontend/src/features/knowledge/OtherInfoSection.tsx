"use client";

import { type FormEvent, useEffect, useId, useState } from "react";

import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { showToast } from "@/shared/ui/toastBus";

import { SaveActions } from "../settings/shared/fields";
import { contentTooLong, knowledgeSaveError } from "./KnowledgeDocumentForm";

/**
 * Campo livre "Outras informações importantes" (Goal024/WU-04, leitura no
 * Goal067): único documento `BUSINESS_INFO` do negócio, escrito por
 * `PUT /v1/knowledge/other-info` — sem criar um segundo — e lido por
 * `GET /v1/knowledge/other-info` para abrir com o texto salvo. Salvar vazio
 * apaga: antes o botão não fazia nada e a IA seguia com o texto antigo
 * (revisão de 2026-12-25).
 */
export function OtherInfoSection({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
} = {}) {
  const contentId = useId();
  const [content, setContent] = useState("");
  const [stored, setStored] = useState("");
  const [reading, setReading] = useState(true);
  const [readError, setReadError] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getProductServices()
      .knowledge.getOtherInfo(controller.signal)
      .then((result) => {
        setContent(result.content);
        setStored(result.content);
        setReading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setReadError(true);
        setReading(false);
      });
    return () => controller.abort();
  }, [reload]);

  const dirty = content !== stored;
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reading || readError) return;
    const value = content.trim();
    setMessage(null);
    if (!value && !stored) {
      setError("Escreva o que a IA deve saber antes de salvar.");
      return;
    }
    const tooLong = contentTooLong(value.length);
    setError(tooLong);
    if (tooLong) return;
    setBusy(true);
    try {
      await getProductServices().knowledge.saveOtherInfo(value);
      setStored(value);
      setContent(value);
      const done = value
        ? "Informações salvas."
        : "Texto apagado. A IA não usa mais estas informações.";
      setMessage(done);
      showToast(done);
    } catch (caught: unknown) {
      setError(knowledgeSaveError(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="settings-panel knowledge-other-info"
      id="outras-informacoes"
    >
      <div className="settings-panel-header">
        <div>
          <h2>Outras informações importantes</h2>
          <p>
            O que não cabe em uma pergunta: formas de pagamento, estacionamento,
            atraso. A IA lê este texto em toda conversa. Se uma resposta acima
            disser algo diferente, vale a resposta.
          </p>
        </div>
      </div>
      {readError && (
        <div className="settings-inline-message" role="alert">
          <p>Não foi possível carregar o texto salvo agora.</p>
          <button
            className="btn btn-tertiary"
            type="button"
            onClick={() => {
              setReadError(false);
              setReading(true);
              setReload((value) => value + 1);
            }}
          >
            Tentar novamente
          </button>
        </div>
      )}
      <form
        className="settings-stack"
        noValidate
        onSubmit={(event) => void save(event)}
      >
        <div className={`field is-wide${error ? " field-error" : ""}`}>
          <label className="label" htmlFor={contentId}>
            Conteúdo
          </label>
          <textarea
            aria-describedby={error ? `${contentId}-error` : undefined}
            aria-invalid={error ? true : undefined}
            aria-readonly={reading || readError}
            className="input"
            id={contentId}
            name="content"
            placeholder="Ex.: horário de intervalo, política de atraso, formas de pagamento aceitas..."
            readOnly={reading || readError}
            rows={6}
            value={content}
            onChange={(event) => {
              if (reading || readError) return;
              setContent(event.target.value);
              setMessage(null);
              setError(null);
            }}
          />
          {error && (
            <span className="field-help" id={`${contentId}-error`} role="alert">
              {error}
            </span>
          )}
        </div>
        <SaveActions
          busy={busy}
          disabled={reading || readError}
          message={message}
          label="Salvar informações"
        />
      </form>
    </section>
  );
}
