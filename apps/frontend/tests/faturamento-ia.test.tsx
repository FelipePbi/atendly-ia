// @vitest-environment jsdom
/**
 * O que a IA fez por você (D-178), no Faturamento.
 *
 * Prova, pelo que a profissional lê:
 * - quanto do faturado veio da IA, com a parte em porcentagem;
 * - clientes novos que chegaram pela IA, o que ela marcou fora do horário e o
 *   que ela remarcou, cada um só quando aconteceu;
 * - "desde que você começou", quando a IA já trouxe clientes;
 * - com a IA desligada e sem nada dela no período, o convite com as mensagens
 *   que chegaram fora do horário — e nenhum convite com o status incerto;
 * - a barra do gráfico com a parte da IA e a legenda.
 *
 * No Início, o mesmo bloco da semana é provado em `inicio-faturamento.test.tsx`.
 */

import { readFileSync } from "node:fs";

import { render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { RevenueReport } from "@/data";
import { aiValueView, periodPhrase } from "@/features/revenue/aiValue";
import { AiValueCard } from "@/features/revenue/AiValueCard";
import { RevenueChart } from "@/features/revenue/RevenueChart";
import { chartBars } from "@/features/revenue/revenueFormat";

import { expectNoA11yViolations } from "./support/a11y";

const NO_AI: RevenueReport["ai"] = {
  billed: { amount: 0, count: 0 },
  expected: { amount: 0, count: 0 },
  share: null,
  newCustomers: { count: 0, amount: 0, names: [] },
  afterHours: { count: 0, amount: 0 },
  rescheduled: { count: 0, amount: 0 },
  acquired: { customers: 0, amount: 0 },
};

function report(overrides: Partial<RevenueReport> = {}): RevenueReport {
  return {
    period: "month",
    start: "2026-10-01",
    end: "2026-10-31",
    today: "2026-10-16",
    timezone: "America/Sao_Paulo",
    window: {
      from: "2026-10-01T03:00:00.000Z",
      to: "2026-10-16T18:00:00.000Z",
    },
    billed: { amount: 1000, count: 8, unvaluedCount: 0, averageTicket: 125 },
    expected: { amount: 250, count: 2, unvaluedCount: 0 },
    previous: {
      start: "2026-09-01",
      end: "2026-09-16",
      amount: 0,
      count: 0,
      partial: true,
    },
    lost: {
      cancelledCount: 0,
      cancelledAmount: 0,
      noShowCount: 0,
      noShowAmount: 0,
    },
    services: [],
    customers: [],
    weekdays: Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      amount: 0,
      count: 0,
    })),
    series: [],
    ai: NO_AI,
    messages: null,
    ...overrides,
  };
}

const WITH_AI = report({
  ai: {
    billed: { amount: 400, count: 3 },
    expected: { amount: 250, count: 2 },
    share: 0.4,
    newCustomers: { count: 5, amount: 800, names: ["Bia", "Carla", "Duda"] },
    afterHours: { count: 4, amount: 320 },
    rescheduled: { count: 0, amount: 0 },
    acquired: { customers: 12, amount: 3200 },
  },
});

describe("frases do que a IA fez", () => {
  test("nomeia o período: corrente e passado", () => {
    expect(periodPhrase(report())).toBe("neste mês");
    expect(
      periodPhrase(report({ start: "2026-09-01", end: "2026-09-30" })),
    ).toBe("em setembro");
    expect(
      periodPhrase(
        report({ period: "year", start: "2025-01-01", end: "2025-12-31" }),
      ),
    ).toBe("em 2025");
    expect(
      periodPhrase(
        report({ period: "day", start: "2026-10-16", end: "2026-10-16" }),
      ),
    ).toBe("hoje");
  });

  test("sem nada da IA e com ela ligada, não diz nada", () => {
    expect(aiValueView(report(), false)).toEqual({ kind: "none" });
  });
});

describe("bloco no Faturamento", () => {
  test("mostra a parte da IA no faturado e só os destaques que aconteceram", async () => {
    const { container } = render(
      <AiValueCard onOpenList={() => undefined} aiOff={false} report={WITH_AI} />,
    );
    const block = screen.getByRole("region", {
      name: "O que a IA fez por você",
    });

    expect(
      within(block).getByRole("heading", {
        name: "A IA marcou R$\u00a0400,00 dos seus R$\u00a01.000,00 neste mês",
      }),
    ).toBeVisible();
    expect(within(block).getByText("40%")).toBeVisible();
    expect(
      within(block).getByText(
        "+ R$ 250,00 em 2 atendimentos que ela já marcou pela frente",
      ),
    ).toBeVisible();

    const items = within(block).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "5clientes novos chegaram pela IAJá gastaram R$\u00a0800,00 · Bia, Carla, Duda e mais 2",
      // Sem "à noite": boa parte é marcada de manhã, antes de abrir.
      "4atendimentos marcados fora do seu horárioR$\u00a0320,00 marcados quando você não estava atendendo",
    ]);
    // Nada remarcado pela IA: o destaque não aparece.
    expect(within(block).queryByText(/remarcad/)).toBeNull();
    expect(
      within(block).getByText(
        "Desde que você começou, a IA trouxe 12 clientes novos, que já faturaram R$ 3.200,00.",
      ),
    ).toBeVisible();
    await expectNoA11yViolations(container);
  });

  test("IA desligada e mensagens fora do horário: convite para ligar a IA", () => {
    render(
      <AiValueCard onOpenList={() => undefined}
        aiOff
        report={report({ messages: { total: 30, outsideHours: 18 } })}
      />,
    );
    expect(
      screen.getByRole("heading", {
        name: "Neste mês, 18 mensagens de clientes chegaram fora do seu horário de atendimento.",
      }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Ligar a IA" })).toHaveAttribute(
      "href",
      "/configuracoes/ia",
    );
  });

  // Revisão de 2026-12-25: quem já tinha usado a IA e desligou nunca via o
  // convite, só "A IA ainda não marcou atendimentos concluídos".
  test("IA desligada por quem já usou: convite do mesmo jeito", () => {
    render(
      <AiValueCard onOpenList={() => undefined}
        aiOff
        report={report({
          ai: { ...NO_AI, acquired: { customers: 12, amount: 3200 } },
          messages: { total: 30, outsideHours: 18 },
        })}
      />,
    );
    expect(screen.getByRole("link", { name: "Ligar a IA" })).toBeVisible();
  });

  test("período que já acabou não diz que a IA ainda não marcou", () => {
    const ai = { ...NO_AI, acquired: { customers: 12, amount: 3200 } };
    const headline = (overrides: Partial<RevenueReport>) => {
      const view = aiValueView(report({ ai, ...overrides }), false);
      return view.kind === "value" ? view.headline : null;
    };
    expect(headline({})).toBe(
      "A IA ainda não marcou atendimentos concluídos neste mês",
    );
    expect(headline({ start: "2026-09-01", end: "2026-09-30" })).toBe(
      "A IA não marcou atendimentos concluídos em setembro",
    );
  });

  test("status incerto ou nenhuma mensagem fora do horário: nenhum convite", () => {
    const { container, rerender } = render(
      <AiValueCard onOpenList={() => undefined}
        aiOff={false}
        report={report({ messages: { total: 30, outsideHours: 18 } })}
      />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <AiValueCard onOpenList={() => undefined}
        aiOff
        report={report({ messages: { total: 30, outsideHours: 0 } })}
      />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<AiValueCard onOpenList={() => undefined} aiOff report={report()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("gráfico", () => {
  test("a barra diz a parte da IA e a legenda aparece", () => {
    const yearly = report({
      period: "year",
      start: "2026-01-01",
      end: "2026-12-31",
      series: [
        {
          start: "2026-01-01",
          amount: 1000,
          count: 6,
          expectedAmount: 0,
          aiAmount: 400,
        },
        {
          start: "2026-02-01",
          amount: 500,
          count: 3,
          expectedAmount: 0,
          aiAmount: 0,
        },
      ],
    });
    render(
      <RevenueChart
        bars={chartBars(yearly)}
        caption="Mês a mês"
        onOpen={() => undefined}
        period="year"
      />,
    );
    expect(
      screen.getByRole("button", { name: /^janeiro, melhor mês/ }),
    ).toHaveAccessibleName(
      "janeiro, melhor mês, R$\u00a01.000,00 faturado, R$\u00a0400,00 marcado pela IA, 6 atendimentos. Abrir o mês",
    );
    expect(screen.getByText("Marcado pela IA")).toBeInTheDocument();
  });

  test("toda coluna com valor tem o valor escrito, não só a maior", () => {
    const yearly = report({
      period: "year",
      start: "2026-01-01",
      end: "2026-12-31",
      series: [
        {
          start: "2026-01-01",
          amount: 9740,
          count: 6,
          expectedAmount: 0,
          aiAmount: 0,
        },
        // Faturado e previsto na mesma coluna: o valor é o da coluna inteira,
        // como no Início. A mesma sexta dizia "495" lá e "R$ 125" aqui.
        {
          start: "2026-02-01",
          amount: 125,
          count: 3,
          expectedAmount: 370,
          aiAmount: 0,
        },
        {
          start: "2026-03-01",
          amount: 0,
          count: 0,
          expectedAmount: 180,
          aiAmount: 0,
        },
        {
          start: "2026-04-01",
          amount: 0,
          count: 0,
          expectedAmount: 0,
          aiAmount: 0,
        },
      ],
    });
    const { container } = render(
      <RevenueChart
        bars={chartBars(yearly)}
        caption="Mês a mês"
        onOpen={() => undefined}
        period="year"
      />,
    );
    const values = [...container.querySelectorAll(".revenue-bar")].map(
      (bar) => bar.querySelector(".revenue-bar-value")?.textContent ?? null,
    );
    expect(values).toEqual(["R$ 9,7 mil", "R$ 495", "R$ 180", null]);
    // Todo mês tem o rótulo embaixo.
    expect(
      [...container.querySelectorAll(".revenue-bar-label")].map(
        (label) => label.textContent,
      ),
    ).toEqual(["jan", "fev", "mar", "abr"]);
  });

  // Revisão de 2026-12-25: em 390 px só cabiam os dias 1 a 14, e no dia 25 o
  // gráfico abria sem hoje e sem o melhor dia.
  test("no celular, o mês abre rolado até hoje; mês passado, até o melhor dia", () => {
    const width = vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockReturnValue(324);
    const barWidth = vi
      .spyOn(HTMLElement.prototype, "offsetWidth", "get")
      .mockReturnValue(24);
    const left = vi
      .spyOn(HTMLElement.prototype, "offsetLeft", "get")
      .mockImplementation(function (this: HTMLElement) {
        return (Number(this.dataset.bar?.slice(8) ?? 1) - 1) * 24;
      });
    const bars = chartBars(
      report({
        series: Array.from({ length: 31 }, (_, index) => ({
          start: `2026-10-${String(index + 1).padStart(2, "0")}`,
          amount: index === 19 ? 900 : 100,
          count: 1,
          expectedAmount: 0,
          aiAmount: 0,
        })),
      }),
    );
    const scrollOf = (today: string) => {
      const { container, unmount } = render(
        <RevenueChart
          bars={bars}
          caption="Dia a dia"
          onOpen={() => undefined}
          period="month"
          today={today}
        />,
      );
      const value = container.querySelector(".revenue-chart-scroll")?.scrollLeft;
      unmount();
      return value;
    };
    // Coluna centrada: 24 × (dia − 1) − (324 − 24) / 2.
    expect(scrollOf("2026-10-25")).toBe(426);
    expect(scrollOf("2026-11-05")).toBe(306);
    width.mockRestore();
    barWidth.mockRestore();
    left.mockRestore();
  });

  // Revisão de 2026-12-25: a cor cheia do melhor dia era quase a de "Marcado
  // pela IA" na legenda, e as colunas tinham 20 px de largura para o dedo.
  test("melhor coluna não troca de cor, e no toque cada uma tem 24 px", () => {
    const css = readFileSync("src/shared/styles/avenly-revenue.css", "utf8");
    const best = /\.revenue-bar\.is-best \.revenue-bar-fill \{([^}]*)\}/.exec(css);
    expect(best?.[1]).toContain("outline");
    expect(best?.[1]).not.toContain("background");
    const touch =
      /@media \(max-width: 767px\), \(pointer: coarse\) \{\s*\.revenue-bars\.is-dense \{\s*min-width: (\d+)px/.exec(
        css,
      );
    expect(Number(touch?.[1]) / 31).toBeGreaterThanOrEqual(24);
  });
});
