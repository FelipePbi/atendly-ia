// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";

import type { SettingsState } from "@/data";
import { AvailabilitySettings } from "@/features/settings/AvailabilitySettings";
import { CalendarSettings } from "@/features/settings/CalendarSettings";
import { offerSimulation } from "@/features/settings/offerPreview";
import { OfferRulesSettings } from "@/features/settings/OfferRulesSettings";

import { expectNoA11yViolations } from "./support/a11y";

/**
 * O que a revisão de 2026-12-25 achou em Configurações › Agenda: opção que
 * sumia, horário de outro aparelho desfeito em silêncio e aviso que faltava.
 */

const updateAvailability = vi.fn();
const getReminders = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/configuracoes/agenda",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    settings: { getReminders, updateAvailability },
  }),
}));

type Rule = NonNullable<SettingsState["availability"]>["rules"][number];

function week(days: number[], startTime = "09:00", endTime = "19:00"): Rule[] {
  return days.map((dayOfWeek) => ({
    active: true,
    dayOfWeek,
    endTime,
    id: `r${dayOfWeek}`,
    startTime,
  }));
}

function settingsWith(
  overrides: Partial<NonNullable<SettingsState["availability"]>> = {},
): SettingsState {
  return {
    ai: { enabled: true, pausedAt: null, tone: "BALANCED" },
    availability: {
      customerChangeMinNoticeMinutes: 0,
      granularityMinutes: 30,
      maxLeadDays: 90,
      minLeadMinutes: 0,
      rules: week([2, 3, 4, 5, 6]),
      timezone: "America/Sao_Paulo",
      ...overrides,
    },
    business: { name: "Studio Marina", timezone: "America/Sao_Paulo" },
    calendar: { source: "AVENLY" },
  } as unknown as SettingsState;
}

const save = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  updateAvailability.mockReset();
  getReminders.mockReset().mockResolvedValue({
    confirmationEnabled: false,
    rules: [],
  });
});

describe("Antecedência e intervalos", () => {
  test("'Sem antecedência mínima' continua na lista depois de escolher outra", async () => {
    // Era o padrão de toda conta e sumia no primeiro toque: não havia volta.
    const user = userEvent.setup();
    render(<OfferRulesSettings settings={settingsWith()} onSaved={vi.fn()} />);

    await user.click(screen.getByRole("radio", { name: "2 h" }));
    const none = screen.getByRole("radio", { name: "Sem antecedência mínima" });
    expect(none).not.toBeChecked();
    await user.click(none);
    expect(none).toBeChecked();
  });

  test("valor gravado fora da lista também não some ao escolher outro", async () => {
    const user = userEvent.setup();
    render(
      <OfferRulesSettings
        settings={settingsWith({ maxLeadDays: 45 })}
        onSaved={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("radio", { name: "30 dias" }));
    expect(screen.getByRole("radio", { name: "45 dias" })).toBeInTheDocument();
  });

  // A tela dizia que a antecedencia valia tambem para a profissional
  // (decisao do dono, 2026-12-26).
  test("diz que a antecedência vale só para a IA", () => {
    render(<OfferRulesSettings settings={settingsWith()} onSaved={vi.fn()} />);
    expect(screen.getByText(/A antecedência vale\s+só para a IA/)).toBeVisible();
  });

  test("salvar não manda os dias e horários, que são de outra tela", async () => {
    updateAvailability.mockResolvedValue(settingsWith().availability);
    const user = userEvent.setup();
    render(<OfferRulesSettings settings={settingsWith()} onSaved={vi.fn()} />);

    await user.click(screen.getByRole("radio", { name: "15 min" }));
    await user.click(save("Salvar"));
    await waitFor(() => expect(updateAvailability).toHaveBeenCalledTimes(1));
    expect(updateAvailability.mock.calls[0]?.[0]).not.toHaveProperty("rules");
  });

  test("valor mudado em outro aparelho aparece, e a edição em curso fica", async () => {
    const user = userEvent.setup();
    const view = render(
      <OfferRulesSettings settings={settingsWith()} onSaved={vi.fn()} />,
    );
    await user.click(screen.getByRole("radio", { name: "2 h" }));
    view.rerender(
      <OfferRulesSettings
        settings={settingsWith({ granularityMinutes: 60 })}
        onSaved={vi.fn()}
      />,
    );
    expect(screen.getByRole("radio", { name: "1 h", checked: true })).toBe(
      within(
        screen.getByRole("radiogroup", {
          name: "Intervalo entre horários oferecidos",
        }),
      ).getByRole("radio", { name: "1 h" }),
    );
    expect(screen.getByRole("radio", { name: "2 h" })).toBeChecked();
  });

  test("o último dia do limite vale inteiro no 'Na prática', como na oferta", () => {
    // Sexta, 8h, com um dia de limite e só o sábado das 10h às 12h.
    const simulation = offerSimulation({
      granularityMinutes: 60,
      maxLeadDays: 1,
      minLeadMinutes: 0,
      minNoticeMinutes: 0,
      now: new Date("2026-12-25T11:00:00.000Z"),
      rules: week([6], "10:00", "12:00"),
      timeZone: "America/Sao_Paulo",
    });
    expect(simulation.day).toBe("Amanhã");
    expect(simulation.pills).toEqual(["10:00", "11:00"]);
  });

  test("'Cancelamento e remarcação' leva direto à parte dela", () => {
    render(<CalendarSettings settings={settingsWith()} />);
    expect(
      screen.getByRole("link", { name: /Cancelamento e remarcação/ }),
    ).toHaveAttribute("href", "/configuracoes/agenda/regras#cancelamento");

    const { container } = render(
      <OfferRulesSettings settings={settingsWith()} onSaved={vi.fn()} />,
    );
    expect(
      within(
        container.querySelector<HTMLElement>("#cancelamento")!,
      ).getByRole("radiogroup", { name: "Cancelar ou remarcar pelo WhatsApp" }),
    ).toBeInTheDocument();
  });
});

describe("Disponibilidade", () => {
  const show = (settings = settingsWith()) =>
    render(<AvailabilitySettings settings={settings} onSaved={vi.fn()} />);

  test("horário mudado em outro aparelho aparece para quem não mexeu em nada", async () => {
    // A releitura chegava e a tela seguia com o velho; salvar o gravava.
    updateAvailability.mockResolvedValue(settingsWith().availability);
    const user = userEvent.setup();
    const view = show();
    view.rerender(
      <AvailabilitySettings
        settings={settingsWith({
          rules: week([1, 2, 3, 4, 5], "08:00", "17:00"),
        })}
        onSaved={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("Começa")).toHaveValue("08:00");
    expect(screen.getByText("Segunda a sexta")).toBeVisible();

    await user.click(save("Salvar alterações"));
    await waitFor(() => expect(updateAvailability).toHaveBeenCalledTimes(1));
    expect(updateAvailability).toHaveBeenCalledWith(
      expect.objectContaining({
        rules: week([1, 2, 3, 4, 5], "08:00", "17:00").map(
          ({ id: _id, ...rule }) => rule,
        ),
      }),
    );
  });

  test("a releitura não apaga o que a pessoa está editando", async () => {
    const user = userEvent.setup();
    const view = show();
    await user.click(screen.getByRole("checkbox", { name: "Domingo" }));
    view.rerender(
      <AvailabilitySettings
        settings={settingsWith({ rules: week([1], "08:00", "17:00") })}
        onSaved={vi.fn()}
      />,
    );
    expect(screen.getByRole("checkbox", { name: "Domingo" })).toBeChecked();
    expect(screen.getByLabelText("Começa")).toHaveValue("09:00");
  });

  test("sem nenhum dia marcado, a tela diz o que isso causa antes de salvar", async () => {
    const user = userEvent.setup();
    const { container } = show(settingsWith({ rules: week([2]) }));
    await user.click(screen.getByRole("checkbox", { name: "Terça" }));
    expect(
      screen.getByText(/Nenhum dia marcado\. Assim a IA não tem horário/),
    ).toBeVisible();
    await expectNoA11yViolations(container);
  });

  test.each([
    [32, "32 atendimentos confirmados continuam na Agenda em dias que você fechou."],
    [1, "1 atendimento confirmado continua na Agenda em dia que você fechou."],
  ])("fechar um dia avisa dos %i que continuam marcados", async (count, copy) => {
    updateAvailability.mockResolvedValue({
      ...settingsWith().availability,
      confirmedOnClosedDays: count,
    });
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("checkbox", { name: "Sábado" }));
    await user.click(save("Salvar alterações"));
    expect(await screen.findByText(new RegExp(copy))).toBeVisible();
  });

  test("editar de novo tira o 'salva' do rodapé", async () => {
    // Reteste de 2026-12-26: "Disponibilidade salva." ficava ao lado de uma
    // mudança que ainda não tinha sido salva.
    updateAvailability.mockResolvedValue(settingsWith().availability);
    const user = userEvent.setup();
    show();
    await user.click(save("Salvar alterações"));
    const note = await screen.findByText("Disponibilidade salva.", {
      ignore: "script, style, .toast-stack *",
    });
    await user.click(screen.getByRole("checkbox", { name: "Domingo" }));
    expect(note).toBeEmptyDOMElement();
  });

  test("horário em branco pede o horário, sem falar em sobreposição nem chamar a API", async () => {
    const user = userEvent.setup();
    show();
    await user.clear(screen.getByLabelText("Começa"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Preencha o início e o fim do horário.",
    );
    await user.click(save("Salvar alterações"));
    expect(updateAvailability).not.toHaveBeenCalled();
  });

  test("falha ao salvar é anunciada como erro", async () => {
    updateAvailability.mockRejectedValue(new Error("boom"));
    const user = userEvent.setup();
    show();
    await user.click(save("Salvar alterações"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível salvar a disponibilidade.",
    );
  });

  test("o voltar vai para a Agenda, de onde a tela foi aberta", () => {
    show();
    expect(
      screen.getByRole("link", { name: "Voltar para Agenda" }),
    ).toHaveAttribute("href", "/configuracoes/agenda");
  });

  test("sair com mudança não salva pergunta antes", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("checkbox", { name: "Domingo" }));
    await user.click(screen.getByRole("link", { name: "Voltar para Agenda" }));
    expect(await screen.findByText("Sair sem salvar?")).toBeVisible();
  });
});
