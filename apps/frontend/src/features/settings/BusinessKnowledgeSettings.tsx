"use client";

import { useCallback, useState } from "react";

import { KnowledgeSection } from "@/features/knowledge/KnowledgeSection";
import { OtherInfoSection } from "@/features/knowledge/OtherInfoSection";
import { useLeaveGuard } from "@/shared/runtime/useLeaveGuard";

import { SettingsPage } from "./shared/SettingsPage";

const OTHER_INFO_HASH = "#outras-informacoes";

export function BusinessKnowledgeSettings() {
  const [questionDirty, setQuestionDirty] = useState(false);
  const [otherInfoDirty, setOtherInfoDirty] = useState(false);
  const { dialog: leaveDialog } = useLeaveGuard(
    questionDirty || otherInfoDirty,
    "/configuracoes/negocio",
  );
  // A âncora é resolvida antes de a lista entrar: com muitas perguntas, "Outras
  // informações" ficava telas abaixo (revisão de 2026-12-25).
  const revealOtherInfo = useCallback(() => {
    if (window.location.hash !== OTHER_INFO_HASH) return;
    document.querySelector(OTHER_INFO_HASH)?.scrollIntoView();
  }, []);

  return (
    <SettingsPage
      backHref="/configuracoes/negocio"
      backLabel="Voltar para Negócio"
      title="Perguntas frequentes"
      description="O que a IA sabe responder sobre o seu negócio."
    >
      <div className="settings-stack">
        <KnowledgeSection
          onDirtyChange={setQuestionDirty}
          onSettled={revealOtherInfo}
        />
        <OtherInfoSection onDirtyChange={setOtherInfoDirty} />
      </div>
      {leaveDialog}
    </SettingsPage>
  );
}
