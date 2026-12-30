"use client";

import type { Referral } from "@/data";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { showToast } from "@/shared/ui/toastBus";

import { PickPersonDialog } from "./PickPersonDialog";
import { personName } from "./referralCopy";

/** Marcou a Maria errada (D-250): escolhe a certa, e o prêmio acompanha. */
export function ChangeReferrerDialog({
  onClose,
  onDone,
  referral,
}: {
  onClose: () => void;
  onDone: () => void;
  referral: Referral;
}) {
  const current = personName(referral.referrerName);
  return (
    <PickPersonDialog
      action="Salvar troca"
      hint={
        referral.status === "COMPLETED"
          ? `Hoje está em nome de ${current}. O prêmio que ela não usou passa para quem você escolher; o que já usou fica com ela.`
          : `Hoje está em nome de ${current}. A amiga não perde nada.`
      }
      onClose={onClose}
      onPick={async (choice) => {
        await getProductServices().loyalty.changeReferrer(referral.id, choice);
        showToast("Indicação corrigida.");
        onDone();
      }}
      title={`Quem indicou ${personName(referral.friendName)}?`}
      withCode
    />
  );
}
