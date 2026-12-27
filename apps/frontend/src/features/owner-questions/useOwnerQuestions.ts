"use client";

import { useCallback, useEffect, useState } from "react";

import type { OwnerQuestion } from "@/data";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { useLiveRefresh } from "@/shared/runtime/useLiveRefresh";

const EVERY_MS = 20_000;

/**
 * Perguntas da IA que esperam a profissional (D-237), relidas enquanto a tela
 * está aberta: a cliente está do outro lado aguardando. A falha não mostra
 * erro: a central de notificações leva à mesma pergunta.
 */
export function useOwnerQuestions(conversationId?: string): {
  questions: OwnerQuestion[];
  remove: (id: string) => void;
} {
  const [questions, setQuestions] = useState<OwnerQuestion[]>([]);
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload((value) => value + 1), []);
  useLiveRefresh(refresh, EVERY_MS);

  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve()
      .then(() => getProductServices().ownerQuestions.list(controller.signal))
      .then((list) => {
        if (!controller.signal.aborted) setQuestions(list);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [reload]);

  const remove = useCallback(
    (id: string) =>
      setQuestions((current) => current.filter((item) => item.id !== id)),
    [],
  );
  return {
    questions: conversationId
      ? questions.filter((item) => item.conversationId === conversationId)
      : questions,
    remove,
  };
}
