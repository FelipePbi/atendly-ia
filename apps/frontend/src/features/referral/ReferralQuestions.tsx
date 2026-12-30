"use client";

import { useCallback, useEffect, useState } from "react";

import type { ReferralQuestions as Questions, ReferrerChoice } from "@/data";
import { useReferralAccess } from "@/features/loyalty/loyaltyAccess";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { useLiveRefresh } from "@/shared/runtime/useLiveRefresh";
import { showToast } from "@/shared/ui/toastBus";

import { PickPersonDialog } from "./PickPersonDialog";
import { personName, referralError } from "./referralCopy";

const SHOWN = 3;

interface Question {
  key: string;
  text: string;
  friend: string;
  hint?: string;
  answer: string;
  dismiss: string;
  register: (choice: ReferrerChoice) => Promise<unknown>;
  discard: () => Promise<unknown>;
}

function questionsFrom(data: Questions): Question[] {
  const { loyalty } = getProductServices();
  return [
    ...data.pending.map((item) => {
      const friend = item.friendName?.trim() || "Uma cliente nova";
      const claimed = item.claimedName?.trim();
      return {
        key: item.id,
        friend,
        text: claimed
          ? `${friend} disse que foi indicada por ${claimed}. Quem é?`
          : `${friend} veio por indicação. De quem?`,
        hint: claimed
          ? `Na conversa, ela escreveu “${claimed}”. O benefício entra quando você escolher.`
          : undefined,
        answer: "Escolher",
        dismiss: "Não reconheço",
        register: (choice: ReferrerChoice) =>
          loyalty.resolveReferral(item.id, choice),
        discard: () => loyalty.dismissReferral(item.id),
      };
    }),
    ...data.firstVisits.map((item) => {
      const friend = personName(item.customerName);
      return {
        key: `visit:${item.customerId}`,
        friend,
        text: `${friend} veio pela primeira vez. Alguém indicou?`,
        answer: "Anotar quem",
        dismiss: "Ninguém",
        register: (choice: ReferrerChoice) =>
          loyalty.registerReferral({
            friendCustomerId: item.customerId,
            ...choice,
          }),
        discard: () => loyalty.noReferrer(item.customerId),
      };
    }),
  ];
}

/**
 * O que só a profissional sabe responder (D-249): "qual Maria?" e "alguém
 * indicou?". No Início e na tela de indicações. Falha não mostra erro: é um
 * lembrete ao lado do dia dela, e nunca o trava.
 */
export function ReferralQuestions({ onChanged }: { onChanged?: () => void }) {
  const access = useReferralAccess();
  const [data, setData] = useState<Questions | null>(null);
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload((value) => value + 1), []);
  useLiveRefresh(refresh);
  const [picking, setPicking] = useState<Question | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!access) return;
    const controller = new AbortController();
    Promise.resolve()
      .then(() =>
        getProductServices().loyalty.referralQuestions(controller.signal),
      )
      .then((next) => {
        if (!controller.signal.aborted) setData(next);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [access, reload]);

  const questions = access && data ? questionsFrom(data) : [];
  if (questions.length === 0) return null;

  function answered() {
    refresh();
    onChanged?.();
  }

  async function discard(question: Question) {
    setBusy(question.key);
    try {
      await question.discard();
      answered();
    } catch (caught) {
      showToast(
        referralError(caught, "Não foi possível salvar. Tente de novo."),
        "danger",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-labelledby="referral-questions"
      className="card referral-questions"
    >
      <h2 id="referral-questions">Quem indicou?</h2>
      <ul>
        {questions.slice(0, SHOWN).map((question) => (
          <li key={question.key}>
            <p>{question.text}</p>
            <span className="referral-question-actions">
              <button
                aria-label={`${question.answer}: ${question.friend}`}
                disabled={busy !== null}
                onClick={() => setPicking(question)}
                type="button"
              >
                {question.answer}
              </button>
              <button
                aria-label={`${question.dismiss}: ${question.friend}`}
                className="is-quiet"
                disabled={busy !== null}
                onClick={() => void discard(question)}
                type="button"
              >
                {question.dismiss}
              </button>
            </span>
          </li>
        ))}
      </ul>
      {questions.length > SHOWN && (
        <p className="return-card-note">
          E mais {questions.length - SHOWN} para responder depois destas.
        </p>
      )}
      {picking && (
        <PickPersonDialog
          hint={picking.hint}
          onClose={() => setPicking(null)}
          onPick={async (choice) => {
            await picking.register(choice);
            setPicking(null);
            showToast("Indicação anotada.");
            answered();
          }}
          title={`Quem indicou ${picking.friend}?`}
          withCode
        />
      )}
    </section>
  );
}
