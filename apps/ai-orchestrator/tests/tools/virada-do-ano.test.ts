/**
 * Data sem ano na virada do ano (simulação de 2026-12-29): "02/01" dito em
 * dezembro foi consultado em janeiro de 2026, que já passou, e a cliente recebeu
 * oferta para 30/12 sem saber por quê. O mês escrito em número era ignorado, e
 * "02/03" virava 2 de janeiro.
 */
import { describe, expect, it, vi } from "vitest";

import { dateSaid } from "../../src/modules/assistant/reply-review.js";
import { DEFAULT_BUSINESS_CONTEXT } from "../../src/modules/tenant-config/business-context.js";
import { AssistantToolRegistry } from "../../src/modules/tools/assistant-tools.js";

const TODAY = "2026-12-29";

describe("a data que a cliente escreveu, em 29/12", () => {
  it.each([
    ["dia 02/01 às 10h", "2027-01-02"],
    ["pode ser 2/1", "2027-01-02"],
    ["02/03 de manhã", "2027-03-02"],
    ["dia 2 de janeiro", "2027-01-02"],
    ["2 de março", "2027-03-02"],
    ["31/12", "2026-12-31"],
    ["hoje mesmo, 29/12", "2026-12-29"],
    ["dia 2", "2027-01-02"],
    ["15/06/2027", "2027-06-15"],
    ["15/06/27", "2027-06-15"],
    ["29/02", "2028-02-29"],
  ])("%s", (text, date) => {
    expect(dateSaid(text, TODAY)).toBe(date);
  });

  // Dito de propósito, ou por engano, o dia que acabou de passar é passado: a
  // IA avisa, em vez de marcar para daqui a um ano.
  it.each([
    ["20/12", "2026-12-20"],
    ["10/12/2026", "2026-12-10"],
  ])("dia que já passou continua passado: %s", (text, date) => {
    expect(dateSaid(text, TODAY)).toBe(date);
  });

  it.each(["02/01 ou 03/01", "02/01 não posso", "1/2 perna", "45/99"])(
    "na dúvida, nenhuma: %s",
    (text) => {
      expect(dateSaid(text, TODAY)).toBeNull();
    },
  );
});

function subject(inbound: string, now = "2026-12-29T15:00:00.000Z") {
  const scheduling = {
    findService: vi.fn(async (id: string) => ({
      id,
      name: "Manicure",
      duration: 40,
      priceType: "FIXED",
      price: 35,
      recurrenceIntervalDays: null,
    })),
    listActiveServices: vi.fn(async () => [{ id: "manicure", name: "Manicure" }]),
    getWeeklyHours: vi.fn(async () =>
      [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        dayOfWeek,
        startTime: "09:00",
        endTime: "18:00",
      })),
    ),
    getAvailableSlotsForServices: vi.fn(async (_ids: string[], startDate: string) => [
      { date: startDate, startTime: "10:00", endTime: "10:40" },
    ]),
    findFutureAppointmentsForPhone: vi.fn(async () => []),
    getCustomerChangePolicy: vi.fn(async () => ({ minNoticeMinutes: 0 })),
    findCustomerCandidatesByPhone: vi.fn(async () => []),
    findCustomerDependentsByPhone: vi.fn(async () => []),
    releaseHold: vi.fn(async () => undefined),
    createHold: vi.fn(async () => ({ id: "hold-1", expiresAt: "2026-12-29T15:10:00Z" })),
  };
  const conversation = { id: "c1", state: {} };
  const history = [{ direction: "INBOUND", body: inbound }];
  const consulted = { value: null as { id: string } | null };
  const prisma = {
    conversation: {
      findUnique: vi.fn(async () => conversation),
      update: vi.fn(async () => conversation),
    },
    message: {
      findFirst: vi.fn(async () => ({ ...history[0], createdAt: new Date() })),
      findMany: vi.fn(async () => history),
    },
    handoff: { findFirst: vi.fn(async () => null) },
    aiToolCall: { findFirst: vi.fn(async () => consulted.value) },
  };
  const registry = new AssistantToolRegistry(
    prisma as never,
    scheduling as never,
    undefined,
    undefined,
    () => new Date(now),
  );
  const call = (name: string, args: Record<string, unknown>) =>
    registry.execute({ id: "call-1", name, args }, {
      conversationId: "c1",
      tenantId: "t1",
      channelId: "ch1",
      userId: "u1",
      requestId: "r1",
      turnId: "turn-2",
      phone: "5511999999999",
      aiRunId: "run-1",
      businessContext: { ...DEFAULT_BUSINESS_CONTEXT, timezone: "America/Sao_Paulo" },
    } as never) as Promise<{ ok: boolean; data?: any; error?: any }>;
  const search = async (startDate: string, days?: number) => {
    const result = await call("get_availability", {
      serviceId: "manicure",
      startDate,
      ...(days ? { days } : {}),
    });
    const asked = scheduling.getAvailableSlotsForServices.mock.calls.at(-1)?.[1];
    return { asked, code: result.error?.code as string | undefined, result };
  };
  const prepare = (date: string, startTime = "10:00") =>
    call("create_appointment", {
      action: "prepare",
      serviceId: "manicure",
      date,
      startTime,
    });
  return { call, consulted, prepare, scheduling, search };
}

describe("a consulta vai para o dia que ela pediu", () => {
  it.each([
    ["ano que já passou", "2026-01-02", 1],
    ["sem dizer quantos dias", "2026-01-02", undefined],
    ["dia e mês trocados", "2026-12-02", 1],
    ["começando antes, em vários dias", "2026-12-29", 3],
    ["outro mês", "2027-02-02", 1],
  ])("%s", async (_label, sent, days) => {
    const { search } = subject("quero manicure dia 02/01 às 10h");
    expect(await search(sent, days)).toMatchObject({ asked: "2027-01-02", code: undefined });
  });

  it("período que já inclui o dia fica como o modelo pediu", async () => {
    const { search } = subject("tem manicure lá pelo dia 02/01?");
    expect((await search("2026-12-30", 7)).asked).toBe("2026-12-30");
  });

  it("depois de ver o dia pedido, pode olhar outro; nunca um que já passou", async () => {
    const { consulted, search } = subject("quero manicure dia 02/01 às 10h");
    consulted.value = { id: "call-0" };
    const other = await search("2027-01-04", 1);
    expect(other.asked).toBe("2027-01-04");
    // Oferecer outro dia sem dizer que mudou foi o que confundiu a cliente.
    expect(other.result.data.warning).toContain("(02/01)");
    expect((await search("2026-01-02", 1)).asked).toBe("2027-01-02");
  });

  it("dia que acabou de passar é recusado, com aviso para dizer isso", async () => {
    const { scheduling, search } = subject("quero manicure dia 20/12");
    const { code, result } = await search("2026-12-20", 1);
    expect(code).toBe("DATE_IN_THE_PAST");
    expect(result.error.message).toContain("ja passou");
    expect(scheduling.getAvailableSlotsForServices).not.toHaveBeenCalled();
  });

  it("ano escrito vale, mesmo quando já passou", async () => {
    const { search } = subject("quero manicure dia 02/01/2026");
    expect((await search("2026-01-02", 1)).code).toBe("DATE_IN_THE_PAST");
  });

  it("na mensagem seguinte, só com a hora, o ano velho também é corrigido", async () => {
    const { search } = subject("às 10h");
    expect((await search("2026-01-02", 1)).asked).toBe("2027-01-02");
  });

  it("no dia 31 à noite, 'dia 1' já é amanhã, no ano novo", async () => {
    // 22h em São Paulo; em UTC já é 1º de janeiro.
    const { search } = subject("quero manicure dia 01/01", "2027-01-01T01:00:00.000Z");
    expect((await search("2026-01-01", 1)).asked).toBe("2027-01-01");
  });
});

describe("nada é preparado em outro dia", () => {
  it("ano velho é corrigido; mês trocado é recusado com o dia certo", async () => {
    const right = subject("quero manicure dia 02/01 às 10h");
    expect(await right.prepare("2026-01-02")).toMatchObject({ ok: true });
    expect(JSON.stringify(right.scheduling.createHold.mock.calls[0])).toContain(
      "2027-01-02",
    );
    const wrong = await subject("quero manicure dia 02/03 às 10h").prepare("2027-01-02");
    expect(wrong.error).toMatchObject({ code: "DATE_MISMATCH" });
    expect(wrong.error.message).toContain("2027-03-02");
  });

  // 02/01/2027 é sábado: marcar qualquer um dos dois seria adivinhar.
  it("dia da semana que não bate com a data vira pergunta", async () => {
    const { prepare } = subject("quero manicure sexta 02/01 às 10h");
    for (const date of ["2027-01-01", "2027-01-02"]) {
      const { error } = await prepare(date);
      expect(error.code).toBe("DATE_CONFLICT");
      expect(error.message).toContain("sábado (02/01)");
    }
  });
});
