"use client";

import { useEffect, useState } from "react";

import type { AiMessageDelivery, AiTone } from "@/data";
import { PushedBar } from "@/shared/layout/PushedBar";
import { useShellConfig } from "@/shared/layout/ShellConfig";
import { resolveMessageDelivery } from "@/shared/messages/messageParts";
import { getProductServices } from "@/shared/runtime/ProductRuntime";

import { readCallDraft } from "./callDraft";
import { ReturnSettingsSection } from "./ReturnSettingsSection";

/**
 * Configurações do retorno, dentro do próprio Retorno (D-210): o mesmo
 * formulário que antes ficava em Configurações › Retorno de clientes. O
 * estilo da IA e o jeito de enviar só servem para o exemplo do texto-base;
 * sem eles, valem o Equilibrado e as várias mensagens curtas.
 */
export function ReturnSettingsScreen() {
  const [tone, setTone] = useState<AiTone>("BALANCED");
  const [delivery, setDelivery] = useState<AiMessageDelivery>("PARTS");
  const [dirty, setDirty] = useState(false);
  // Veio de "Ajustar", na revisão de Chamar clientes: volta para lá.
  const [calling] = useState(() => readCallDraft() !== null);
  const backHref = calling ? "/retorno/chamar" : "/retorno";

  useEffect(() => {
    const controller = new AbortController();
    getProductServices()
      .settings.get(controller.signal)
      .then((state) => {
        setTone(state.ai.tone ?? "BALANCED");
        setDelivery(resolveMessageDelivery(state.ai.messageDelivery));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  useShellConfig({
    active: "retorno",
    module: "directory",
    pushed: true,
    title: "Configurações do retorno",
  });

  return (
    <div className="return-page">
      <PushedBar
        backHref={backHref}
        backLabel={
          calling ? "Voltar para Chamar clientes" : "Voltar para o retorno"
        }
        swipeBack={!dirty}
        title="Configurações"
      />
      <div className="return-content">
        <ReturnSettingsSection
          backHref={backHref}
          delivery={delivery}
          onDirtyChange={setDirty}
          tone={tone}
        />
      </div>
    </div>
  );
}
