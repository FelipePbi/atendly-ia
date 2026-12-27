"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import type { OwnerQuestion } from "@/data";
import { schedulingRefusalCode } from "@/data/http/schedulingRefusal";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Button } from "@/shared/ui/Button";
import { DateField, TimeField } from "@/shared/ui/pickers/PickerFields";
import { showToast } from "@/shared/ui/toastBus";

type Failure = { message: string; reconnect?: boolean };

/** Só estes assuntos abrem um horário na agenda. */
const BOOKING_TOPICS = new Set(["HOLIDAY", "OUTSIDE_HOURS"]);

/**
 * A pergunta da IA com Sim e Não (D-237, pedido de 2026-12-27). O toque mostra
 * a mensagem que a cliente vai receber, já escrita e editável, e só "Enviar"
 * a manda. No Sim com dia e hora, o horário fica liberado só para ela.
 */
export function OwnerQuestionCard({
  onAnswered,
  question,
  showConversationLink = true,
}: {
  onAnswered: (id: string) => void;
  question: OwnerQuestion;
  showConversationLink?: boolean;
}) {
  const fieldId = useId();
  const [answer, setAnswer] = useState<"NO" | "YES" | null>(null);
  const [text, setText] = useState("");
  const [edited, setEdited] = useState(false);
  const [date, setDate] = useState(question.requestedDate ?? "");
  const [time, setTime] = useState(question.requestedTime ?? "");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const yesRef = useRef<HTMLButtonElement>(null);
  const noRef = useRef<HTMLButtonElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const returnTo = useRef<"NO" | "YES" | null>(null);
  const name = question.contactName ?? "Uma cliente";
  const bookable = BOOKING_TOPICS.has(question.topic);

  // O foco segue o que apareceu: a mensagem ao escolher, o botão ao voltar.
  useEffect(() => {
    if (answer) {
      textRef.current?.focus({ preventScroll: true });
      return;
    }
    if (returnTo.current === "YES") yesRef.current?.focus();
    if (returnTo.current === "NO") noRef.current?.focus();
    returnTo.current = null;
  }, [answer]);

  function choose(next: "NO" | "YES") {
    setAnswer(next);
    setText(
      next === "NO" ? question.replyNo : replyFor(question, date, time),
    );
    setEdited(false);
    setFailure(null);
  }

  function changeWhen(nextDate: string, nextTime: string) {
    setDate(nextDate);
    setTime(nextTime);
    if (!edited) setText(replyFor(question, nextDate, nextTime));
  }

  async function send() {
    if (!answer || busy || !text.trim()) return;
    if (answer === "YES" && bookable && Boolean(time) && !date) {
      setFailure({ message: "Escolha também o dia." });
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      const result = await getProductServices().ownerQuestions.answer(
        question.id,
        {
          answer,
          text: text.trim(),
          ...(answer === "YES" && bookable && date && time
            ? { date, startTime: time }
            : {}),
        },
      );
      showToast(
        result.delivered
          ? `Resposta enviada para ${name}.`
          : "Resposta salva, mas a entrega não foi confirmada. Confira na conversa.",
        result.delivered ? "success" : "danger",
      );
      onAnswered(question.id);
    } catch (caught) {
      const code = schedulingRefusalCode(caught);
      if (
        code === "OWNER_QUESTION_ALREADY_ANSWERED" ||
        code === "OWNER_QUESTION_NOT_FOUND"
      ) {
        showToast("Essa pergunta já foi respondida.");
        onAnswered(question.id);
        return;
      }
      setFailure(failureCopy(code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article
      aria-label={`Pergunta de ${name}`}
      className="owner-question"
      data-answering={answer ? "" : undefined}
    >
      <p className="owner-question-text">
        <strong>{name}</strong> quer saber: {question.question}
      </p>
      {answer === null ? (
        <div className="owner-question-actions">
          <button
            className="owner-question-choice is-yes"
            onClick={() => choose("YES")}
            ref={yesRef}
            type="button"
          >
            Sim
          </button>
          <button
            className="owner-question-choice"
            onClick={() => choose("NO")}
            ref={noRef}
            type="button"
          >
            Não
          </button>
          {showConversationLink && (
            <Link
              className="owner-question-link"
              href={`/conversas/${encodeURIComponent(question.conversationId)}`}
            >
              Ver conversa
            </Link>
          )}
        </div>
      ) : (
        <div className="owner-question-reply">
          {answer === "YES" && bookable && (
            <>
              <div className="owner-question-when">
                <label htmlFor={`${fieldId}-date`}>
                  Dia
                  <DateField
                    className="input"
                    disabled={busy}
                    id={`${fieldId}-date`}
                    onValueChange={(value) => changeWhen(value, time)}
                    value={date}
                  />
                </label>
                <label htmlFor={`${fieldId}-time`}>
                  Hora
                  <TimeField
                    className="input"
                    disabled={busy}
                    id={`${fieldId}-time`}
                    onValueChange={(value) => changeWhen(date, value)}
                    value={time}
                  />
                </label>
              </div>
              <p className="owner-question-hint">
                {date && time
                  ? "Esse horário fica liberado só para ela. A IA marca se ela aceitar."
                  : "Com dia e hora, a IA já consegue marcar se ela aceitar."}
              </p>
            </>
          )}
          <label
            className="owner-question-message"
            htmlFor={`${fieldId}-text`}
          >
            Mensagem que ela vai receber
            <textarea
              disabled={busy}
              id={`${fieldId}-text`}
              maxLength={1000}
              onChange={(event) => {
                setText(event.target.value);
                setEdited(true);
              }}
              ref={textRef}
              rows={3}
              value={text}
            />
          </label>
          {failure && (
            <p className="owner-question-error" role="alert">
              {failure.message}{" "}
              {failure.reconnect && (
                <Link href="/configuracoes/whatsapp">Reconectar WhatsApp</Link>
              )}
            </p>
          )}
          <div className="owner-question-actions">
            <Button
              disabled={!text.trim()}
              loading={busy}
              onClick={() => void send()}
              type="button"
            >
              Enviar
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                returnTo.current = answer;
                setAnswer(null);
              }}
              type="button"
              variant="tertiary"
            >
              Voltar
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}

/** O texto da IA vale para o que a cliente pediu; outra hora tem frase própria. */
function replyFor(
  question: OwnerQuestion,
  date: string,
  time: string,
): string {
  const asked =
    date === (question.requestedDate ?? "") &&
    time === (question.requestedTime ?? "");
  if (asked || !date || !time) return question.replyYes;
  const [, month, day] = date.split("-");
  return `Consigo te atender no dia ${day}/${month} às ${time}. Posso marcar?`;
}

function failureCopy(code: string | undefined): Failure {
  switch (code) {
    case "SLOT_UNAVAILABLE":
      return { message: "Já tem atendimento nesse horário. Escolha outra hora." };
    case "BOOKING_GRANT_IN_THE_PAST":
      return { message: "Esse horário já passou. Escolha outro." };
    case "CHANNEL_NOT_CONNECTED":
      return {
        message: "O WhatsApp está desconectado, e a resposta não saiu.",
        reconnect: true,
      };
    default:
      return { message: "Não foi possível enviar. Tente de novo." };
  }
}
