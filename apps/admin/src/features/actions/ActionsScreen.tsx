"use client";

import type { AdminActionList } from "@avenly-ia/public-api-contract";

import { usePeriod } from "@/lib/period";
import { useLive } from "@/lib/useLive";
import { Page, Section } from "@/ui/Page";

import { ActionList } from "./ActionList";

export function ActionsScreen() {
  const { period } = usePeriod();
  const live = useLive<AdminActionList>("/v1/admin/actions", period);
  return (
    <Page
      live={live}
      readAt={(data) => data.period.to}
      subtitle="Tudo o que foi feito por aqui, por quem e quando"
      title="Registro"
    >
      {(data) => (
        <Section title="Ações no período">
          <ActionList
            empty="Nenhuma ação no período."
            items={data.items}
            linked
          />
        </Section>
      )}
    </Page>
  );
}
