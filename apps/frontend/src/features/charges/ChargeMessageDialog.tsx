"use client";

import { useEffect, useRef, useState } from "react";

import type { Charge, ChargeMessageResult } from "@/data";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";

import {
  chargeError,
  chargeErrorCode,
  chargeName,
  fillMessage,
  MESSAGE_TEMPLATE,
} from "./chargeFormat";

/** Respiro entre uma cliente e outra: rajada é o que faz o WhatsApp bloquear. */
const GAP_MS = 2_500;

type Result = { text: string; tone: "error" | "ok" };

const OUTCOMES: Record<ChargeMessageResult["outcome"], Result> = {
  FAILED: { text: "Não foi possível confirmar o envio", tone: "error" },
  HELD: { text: "Não enviada: modo sandbox ligado", tone: "error" },
  NOT_ALLOWED: {
    text: "Não enviada: a IA ainda não está liberada para este número",
    tone: "error",
  },
  SENT: { text: "Enviada", tone: "ok" },
};

/**
 * Manda o lembrete para uma ou várias clientes (D-244), uma por vez. O texto é
 * o que ela vê aqui; a IA só entrega, e segue a conversa se a cliente
 * responder.
 */
export function ChargeMessageDialog({
  charges,
  onClose,
  onUpdated,
}: {
  charges: Charge[];
  onClose: () => void;
  onUpdated: (charge: Charge) => void;
}) {
  const reachable = charges.filter((charge) => charge.customerPhone);
  const missing = charges.length - reachable.length;
  const [only] = reachable.length === 1 ? reachable : [];
  const [text, setText] = useState(() =>
    only ? fillMessage(MESSAGE_TEMPLATE, only) : MESSAGE_TEMPLATE,
  );
  const [results, setResults] = useState<Record<string, Result>>({});
  const [phase, setPhase] = useState<"done" | "sending" | "writing">("writing");
  const [error, setError] = useState<string | null>(null);
  const stopped = useRef(false);
  useEffect(() => {
    stopped.current = false;
    return () => {
      stopped.current = true;
    };
  }, []);
  const [first] = reachable;
  const sent = Object.values(results).filter((item) => item.tone === "ok").length;

  async function send() {
    setPhase("sending");
    setError(null);
    for (const [index, charge] of reachable.entries()) {
      if (index > 0)
        await new Promise((resolve) => window.setTimeout(resolve, GAP_MS));
      if (stopped.current) return;
      let result: Result;
      try {
        const answer = await getProductServices().charges.message(
          charge.id,
          fillMessage(text, charge),
        );
        onUpdated(answer.charge);
        result = OUTCOMES[answer.outcome];
      } catch (caught) {
        const message = chargeError(caught, "Não foi possível enviar.");
        // Sem WhatsApp nenhuma das próximas sairia.
        if (chargeErrorCode(caught) === "CHANNEL_NOT_CONNECTED") {
          setError(message);
          setPhase(index === 0 ? "writing" : "done");
          return;
        }
        result = { text: message, tone: "error" };
      }
      if (stopped.current) return;
      setResults((current) => ({ ...current, [charge.id]: result }));
    }
    setPhase("done");
  }

  return (
    <Dialog
      eyebrow={only ? chargeName(only) : `${reachable.length} clientes`}
      onClose={onClose}
      open
      title="Enviar lembrete"
    >
      <div className="charge-form">
        {phase === "writing" ? (
          <>
            {reachable.length > 0 && (
              <label className="field">
                <span className="label">Mensagem</span>
                <textarea
                  className="input charge-text"
                  maxLength={800}
                  onChange={(event) => setText(event.target.value)}
                  rows={5}
                  value={text}
                />
                {!only && (
                  <span className="field-help">
                    [nome], [valor] e [atendimento] viram os dados de cada
                    cliente.
                  </span>
                )}
              </label>
            )}
            {!only && first && (
              <div className="charge-preview">
                <span className="label">Como chega para {chargeName(first)}</span>
                <p>{fillMessage(text, first)}</p>
              </div>
            )}
            <p className="field-help">
              Sai pelo WhatsApp do negócio. Se ela responder, a IA conversa e te
              avisa quando combinar uma data.
            </p>
            {missing > 0 && (
              <p className="field-help">
                {missing === 1
                  ? "1 cliente está sem telefone e não vai receber."
                  : `${missing} clientes estão sem telefone e não vão receber.`}
              </p>
            )}
          </>
        ) : (
          <>
            <p aria-live="polite" role="status">
              {phase === "sending"
                ? `Enviando ${Math.min(Object.keys(results).length + 1, reachable.length)} de ${reachable.length}. Deixe esta janela aberta.`
                : sent === reachable.length
                  ? sent === 1
                    ? "Mensagem enviada."
                    : `${sent} mensagens enviadas.`
                  : `${sent} de ${reachable.length} enviadas.`}
            </p>
            <ul className="charge-results">
              {reachable.map((charge) => {
                const result = results[charge.id];
                return (
                  <li key={charge.id}>
                    <strong>{chargeName(charge)}</strong>
                    <span className={result ? `is-${result.tone}` : undefined}>
                      {result?.text ??
                        (phase === "sending" ? "Na fila" : "Não enviada")}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {phase === "writing" ? (
            <>
              <Button onClick={onClose} type="button" variant="secondary">
                Cancelar
              </Button>
              <Button
                disabled={reachable.length === 0 || !text.trim()}
                onClick={() => void send()}
                type="button"
              >
                {reachable.length > 1
                  ? `Enviar para ${reachable.length}`
                  : "Enviar"}
              </Button>
            </>
          ) : (
            <Button
              onClick={onClose}
              type="button"
              variant={phase === "sending" ? "secondary" : "primary"}
            >
              {phase === "sending" ? "Parar envio" : "Fechar"}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
