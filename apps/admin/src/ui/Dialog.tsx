"use client";

import { type ReactNode, useId, useLayoutEffect, useRef } from "react";

import { Icon } from "./Icon";

/**
 * Diálogo nativo: prende o foco, fecha com Esc e devolve o foco sozinho. O
 * cartão é o `.modal` do app.
 */
export function Dialog({
  children,
  onClose,
  title,
}: {
  children: ReactNode;
  onClose: () => void;
  title: string;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  // De layout: fecha antes de sair da página, e só assim o foco volta a quem
  // abriu.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      aria-labelledby={titleId}
      className="adm-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      ref={ref}
    >
      <div className="modal">
        <div className="modal-header">
          <h2 id={titleId}>{title}</h2>
          <button
            aria-label="Fechar"
            className="icon-btn"
            onClick={onClose}
            type="button"
          >
            <Icon name="x" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
