"use client";

import { useEffect, useRef } from "react";

import type { SettingsState } from "@/data";
import { WhatsAppConnectionPanel } from "@/features/whatsapp/WhatsAppConnectionPanel";
import { useOptionalSystemStatus } from "@/shared/runtime/systemStatus";

import { SettingsPage } from "./shared/SettingsPage";
import { WhatsAppConnectedSettings } from "./WhatsAppConnectedSettings";

export function WhatsAppSettings({
  onSaved,
  onStatusChange,
  settings,
}: {
  onSaved?: (state: SettingsState) => void;
  onStatusChange: (connected: boolean) => void;
  settings: SettingsState;
}) {
  const status = useOptionalSystemStatus();
  const connectedRef = useRef<boolean | null>(null);
  // O número mudou de estado nesta tela: a leitura seguinte do status pode
  // trazer a IA desligada, porque trocar o número exige refazer o teste.
  const changedRef = useRef(false);

  // Sem isto, o aviso "Atendimento automático parado" continuava em cima de um
  // número recém-conectado, até a próxima leitura (revisão de 2026-12-25).
  function handleStatusChange(connected: boolean) {
    onStatusChange(connected);
    const view = status?.whatsappView;
    const known =
      connectedRef.current ??
      (view === "active" ? true : view === "off" ? false : null);
    connectedRef.current = connected;
    if (known === null || known === connected) return;
    changedRef.current = true;
    status?.refresh();
  }

  const desired = status?.ai?.desiredEnabled;
  useEffect(() => {
    if (!changedRef.current || desired === undefined) return;
    if (desired === settings.ai.enabled) return;
    onSaved?.({ ...settings, ai: { ...settings.ai, enabled: desired } });
  }, [desired, onSaved, settings]);

  return (
    <SettingsPage
      title="WhatsApp"
      description="Acompanhe a sessão, conecte, reconecte ou desconecte o número real."
    >
      <WhatsAppConnectionPanel
        onStatusChange={handleStatusChange}
        renderConnected={(context) => (
          <WhatsAppConnectedSettings
            aiEnabled={desired ?? settings.ai.enabled}
            context={context}
            settings={settings}
          />
        )}
      />
    </SettingsPage>
  );
}
