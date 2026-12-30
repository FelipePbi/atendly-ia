import type { LoyaltyMeasurement } from "@avenly-ia/public-api-contract";

import { formatCount, plural } from "@/lib/format";
import { Badge } from "@/ui/Badge";
import { Section } from "@/ui/Page";
import { Stat } from "@/ui/Stat";

const days = (value: number | null) =>
  value === null
    ? "Sem dado"
    : `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dias`;
const date = (iso: string) => iso.split("-").reverse().join("/");

/** O que o teste diz agora, sem chamar de resultado o que ainda é indício. */
export function verdict(data: LoyaltyMeasurement): {
  label: string;
  tone: "danger" | "neutral" | "success" | "warning";
  text: string;
} {
  const { changePercent } = data;
  if (changePercent === null) {
    return {
      label: "Sem comparação",
      tone: "neutral",
      text: "Ainda não há cliente com duas visitas antes do cartão e uma volta depois.",
    };
  }
  const size = Math.abs(changePercent).toLocaleString("pt-BR");
  const text =
    changePercent < 0
      ? `Voltam ${size}% mais cedo do que antes.`
      : changePercent > 0
        ? `Voltam ${size}% mais tarde do que antes.`
        : "Voltam no mesmo ritmo de antes.";
  if (!data.ready) {
    return { label: "Cedo para concluir", tone: "neutral", text };
  }
  const reached = changePercent <= data.goalPercent;
  return {
    label: `${reached ? "Meta atingida" : "Abaixo da meta"}${data.solid ? "" : ", só indício"}`,
    tone: reached ? "success" : "warning",
    text,
  };
}

/** Medição do teste da Fidelidade (D-250): só números, nenhum nome. */
export function LoyaltyTest({ data }: { data: LoyaltyMeasurement }) {
  const { label, text, tone } = verdict(data);
  return (
    <Section
      hint={
        data.startedOn && data.endsOn
          ? `Cartão ligado em ${date(data.startedOn)}. O teste de quatro meses vai até ${date(data.endsOn)}. Meta: voltar ${Math.abs(data.goalPercent)}% mais cedo`
          : undefined
      }
      title="Teste da Fidelidade"
    >
      <p className="adm-loyalty-verdict">
        <Badge label={label} tone={tone} /> <span>{text}</span>
      </p>
      <div className="adm-stats is-six">
        <Stat
          hint="Dias entre visitas da cliente do meio, antes do cartão"
          label="Antes"
          text={days(data.beforeDays)}
        />
        <Stat
          hint="Conta também quem está demorando a voltar"
          label="Depois"
          text={days(data.afterDays)}
        />
        <Stat
          hint={`${plural(data.earlier, "volta mais cedo", "voltam mais cedo")}, ${plural(data.later, "mais tarde", "mais tarde")}`}
          label="Clientes comparadas"
          text={`${formatCount(data.compared)} de ${formatCount(data.customersWithCard)}`}
        />
        <Stat
          hint={`${formatCount(data.rewardsUsed)} já ${data.rewardsUsed === 1 ? "usado" : "usados"}`}
          label="Prêmios liberados"
          text={formatCount(data.rewardsIssued)}
        />
        <Stat
          hint="Vieram pelo indique e ganhe"
          label="Amigas novas"
          text={formatCount(data.friendsCame)}
        />
        <Stat
          hint="Pediram para sair ou foram tiradas"
          label="Fora da fidelidade"
          text={formatCount(data.leftProgram)}
        />
      </div>
    </Section>
  );
}
