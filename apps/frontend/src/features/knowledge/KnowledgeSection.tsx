"use client";

import { useCallback, useEffect, useState } from "react";

import { BffHttpError, type KnowledgeDocument, type Service } from "@/data";
import { Icon } from "@/shared/icons/Icon";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Dialog } from "@/shared/ui/Dialog";
import { Skeleton } from "@/shared/ui/States";
import { showToast } from "@/shared/ui/toastBus";

import {
  KNOWLEDGE_TYPE_LABELS,
  KnowledgeDocumentForm,
} from "./KnowledgeDocumentForm";

/**
 * Conhecimento do negócio editável (Goal024/WU-04, Goal012/§Conhecimento): o
 * que a IA usa como referência — pergunta frequente, orientação, cuidado,
 * procedimento e política, para todos os serviços ou para um. `BUSINESS_INFO`
 * (o campo livre "Outras informações importantes") é excluído desta lista de
 * propósito: ele vive em `OtherInfoSection`, porque o contrato reserva esse
 * type ao `PUT /v1/knowledge/other-info`.
 *
 * A lista vem só com o título; a resposta é lida ao abrir a edição. "Remover"
 * inativa a versão vigente no servidor, que guarda o histórico.
 */
export function KnowledgeSection({
  onDirtyChange,
  onSettled,
}: {
  onDirtyChange?: (dirty: boolean) => void;
  /** A lista entrou (ou falhou): a altura da página não muda mais. */
  onSettled?: () => void;
} = {}) {
  const [documents, setDocuments] = useState<KnowledgeDocument[] | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<KnowledgeDocument | "new" | null>(
    null,
  );
  const [removing, setRemoving] = useState<KnowledgeDocument | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      getProductServices().knowledge.list({}, controller.signal),
      getProductServices().serviceCatalog.list(controller.signal),
    ])
      .then(([documentList, serviceList]) => {
        setDocuments(
          documentList.filter((item) => item.type !== "BUSINESS_INFO"),
        );
        setServices(serviceList.items);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted)
          setLoadError(
            requestError(caught, "Não foi possível carregar suas perguntas."),
          );
      });
    return () => controller.abort();
  }, [reload]);

  const settled = documents !== null || loadError !== null;
  useEffect(() => {
    if (settled) onSettled?.();
  }, [onSettled, settled]);

  function serviceName(serviceId: string | null): string {
    if (!serviceId) return "Todos os serviços";
    return (
      services.find((service) => service.id === serviceId)?.name ??
      "Serviço não encontrado"
    );
  }

  function upsertDocument(document: KnowledgeDocument, previousId?: string) {
    setDocuments((current) => {
      const list = current ?? [];
      const matchId = previousId ?? document.id;
      const index = list.findIndex((item) => item.id === matchId);
      if (index === -1) return [document, ...list];
      const next = [...list];
      next[index] = document;
      return next;
    });
  }

  const closeForm = useCallback(() => setEditing(null), []);
  const closeRemove = useCallback(() => {
    if (busy) return;
    setRemoving(null);
    setRemoveError(null);
  }, [busy]);

  async function remove() {
    if (!removing) return;
    setBusy(true);
    setRemoveError(null);
    try {
      await getProductServices().knowledge.deactivate(removing.id);
      setDocuments((current) =>
        (current ?? []).filter((item) => item.id !== removing.id),
      );
      showToast("Pergunta removida. A IA não usa mais esta resposta.");
      setRemoving(null);
    } catch {
      // Dentro da janela: atrás dela ninguém via (revisão de 2026-12-25).
      setRemoveError(
        "Não deu para remover. A IA continua usando esta resposta; tente de novo.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-panel knowledge-panel">
      <div className="settings-panel-header">
        <div>
          <h2>Perguntas e respostas</h2>
          <p>
            A IA usa estas respostas para atender suas clientes: dúvidas comuns,
            cuidados, orientações e políticas.
          </p>
        </div>
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => setEditing("new")}
        >
          <Icon name="plus" />
          Nova pergunta
        </button>
      </div>

      {!documents && !loadError ? (
        <div aria-busy="true" className="settings-stack">
          <Skeleton style={{ width: "100%", height: 56 }} />
          <Skeleton style={{ width: "100%", height: 56 }} />
        </div>
      ) : loadError ? (
        <div className="settings-inline-message" role="alert">
          <p>{loadError}</p>
          <button
            className="btn btn-tertiary"
            type="button"
            onClick={() => {
              setLoadError(null);
              setDocuments(null);
              setReload((value) => value + 1);
            }}
          >
            Tentar novamente
          </button>
        </div>
      ) : documents && documents.length === 0 ? (
        <p className="muted small">
          Nenhuma pergunta ainda. Comece pelas que suas clientes mais fazem.
        </p>
      ) : (
        <div className="knowledge-list">
          {documents?.map((document) => (
            <div className="knowledge-row" key={document.id}>
              <div className="knowledge-row-copy">
                <strong>{document.title}</strong>
                <span>
                  {KNOWLEDGE_TYPE_LABELS[document.type]} ·{" "}
                  {serviceName(document.serviceId)}
                </span>
              </div>
              <div className="knowledge-row-actions">
                <button
                  aria-label={`Editar "${document.title}"`}
                  className="btn btn-tertiary"
                  type="button"
                  onClick={() => setEditing(document)}
                >
                  Editar
                </button>
                <button
                  aria-label={`Remover "${document.title}"`}
                  className="btn btn-tertiary"
                  type="button"
                  onClick={() => setRemoving(document)}
                >
                  Remover
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <KnowledgeDocumentForm
          document={editing === "new" ? null : editing}
          existing={documents ?? []}
          services={services}
          onClose={closeForm}
          onDirtyChange={onDirtyChange}
          onSaved={(document) => {
            upsertDocument(
              document,
              editing === "new" ? undefined : editing.id,
            );
            setEditing(null);
          }}
        />
      )}

      <Dialog
        onClose={closeRemove}
        open={removing !== null}
        title="Remover esta pergunta?"
      >
        <p className="settings-modal-copy">
          A IA deixa de usar a resposta de “{removing?.title}” na hora.
        </p>
        {removeError && (
          <p className="field-help is-error" role="alert">
            {removeError}
          </p>
        )}
        <div className="modal-actions">
          <button
            className="btn btn-secondary"
            disabled={busy}
            type="button"
            onClick={closeRemove}
          >
            Manter
          </button>
          <button
            className="btn btn-danger"
            disabled={busy}
            type="button"
            onClick={() => void remove()}
          >
            {busy ? "Removendo..." : "Remover"}
          </button>
        </div>
      </Dialog>
    </section>
  );
}

function requestError(caught: unknown, fallback: string): string {
  if (!(caught instanceof BffHttpError)) return fallback;
  return `${fallback} Referência: ${caught.requestId}`;
}
