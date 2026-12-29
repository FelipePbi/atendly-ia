import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { Chart } from "@/ui/Chart";
import { Stat } from "@/ui/Stat";

const props = {
  bucket: "day" as const,
  empty: "Nada no período.",
  series: [
    { key: "ai" as const, label: "IA" },
    { key: "owner" as const, label: "Profissional" },
  ],
  title: "Mensagens",
};

describe("gráfico", () => {
  it("cada barra diz tudo a quem não vê, e a tabela traz os mesmos números", async () => {
    render(
      <Chart
        {...props}
        points={[
          { bucket: "2026-12-27", ai: 3, owner: 1 },
          { bucket: "2026-12-28", ai: 0, owner: 0 },
        ]}
      />,
    );
    expect(
      screen.getByRole("button", { name: "27/12, IA: 3, Profissional: 1" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ver tabela" }));
    expect(
      screen.getByRole("table", { name: "Mensagens" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(3);
  });

  it("sem movimento, diz isso em vez de mostrar um eixo vazio", () => {
    render(
      <Chart {...props} points={[{ bucket: "2026-12-27", ai: 0, owner: 0 }]} />,
    );
    expect(screen.getByText("Nada no período.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("comparação com o período anterior", () => {
  const stat = (value: number, previous: number, goodWhen?: "down") =>
    render(
      <Stat
        goodWhen={goodWhen}
        label="x"
        previous={previous}
        text={String(value)}
        value={value}
      />,
    ).container;

  it("subir é bom, menos em falha", () => {
    expect(stat(12, 10).querySelector(".is-good")).toHaveTextContent("20%");
    expect(stat(12, 10, "down").querySelector(".is-bad")).not.toBeNull();
  });

  it("não inventa porcentagem sem período anterior", () => {
    expect(stat(12, 0)).toHaveTextContent("nada no período anterior");
    expect(stat(0, 0)).toHaveTextContent("igual ao período anterior");
    expect(stat(500, 10)).toHaveTextContent("Mais de 10 vezes");
  });
});
