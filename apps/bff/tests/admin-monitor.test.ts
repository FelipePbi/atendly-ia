import { ADMIN_CONDITIONS } from "@avenly-ia/public-api-contract";
import { describe, expect, it } from "vitest";

import { estimateBalance } from "../src/modules/admin/balance.js";
import {
  conditionsOf,
  incidentEmail,
  type PlatformSnapshot,
} from "../src/modules/admin/monitor.js";

function snapshot(change: Partial<PlatformSnapshot> = {}): PlatformSnapshot {
  return {
    checkedAt: new Date("2026-12-29T12:00:00Z"),
    probes: [],
    bffDatabase: null,
    ai: null,
    scheduling: null,
    whatsapp: null,
    host: {
      loadAverage: 0,
      cpus: 4,
      memoryTotalBytes: 100,
      memoryFreeBytes: 50,
      diskTotalBytes: 100,
      diskFreeBytes: 50,
    },
    lowBalance: null,
    ...change,
  };
}

const down = (service: PlatformSnapshot["probes"][number]["service"]) =>
  ({ service, status: "DOWN", latencyMs: null, detail: null }) as const;

describe("o que o vigia acusa", () => {
  it("tudo certo não acusa nada, e estado desconhecido não vira queda", () => {
    expect(
      conditionsOf(
        snapshot({
          probes: [
            { service: "bff", status: "UP", latencyMs: 2, detail: null },
            {
              service: "platform-whatsapp",
              status: "UNKNOWN",
              latencyMs: null,
              detail: "NOT_CONFIGURED",
            },
          ],
        }),
      ),
    ).toEqual([]);
  });

  it("crédito esgotado é diferente de OpenAI recusando", () => {
    const withState = (state: "NO_CREDIT" | "FAILING") =>
      conditionsOf(
        snapshot({
          probes: [down("openai")],
          ai: { ai: { state }, inbox: { stuck: 0 } } as PlatformSnapshot["ai"],
        }),
      ).map((condition) => condition.key);
    expect(withState("NO_CREDIT")).toEqual(["openai-credit"]);
    expect(withState("FAILING")).toEqual(["openai-failing"]);
  });

  it("fila parada, lembrete atrasado, disco cheio e saldo baixo", () => {
    const keys = conditionsOf(
      snapshot({
        ai: {
          ai: { state: "OK" },
          inbox: { stuck: 1 },
        } as PlatformSnapshot["ai"],
        scheduling: {
          reminders: { late: 3 },
        } as PlatformSnapshot["scheduling"],
        host: { ...snapshot().host, diskFreeBytes: 9 },
        lowBalance: "Restam cerca de US$ 0,40.",
      }),
    );
    expect(keys).toEqual([
      { key: "openai-low-balance", detail: "Restam cerca de US$ 0,40." },
      { key: "inbox-stuck", detail: "1 mensagem." },
      { key: "reminders-late", detail: "3 lembretes." },
      { key: "disk-full", detail: "9% livre." },
    ]);
  });

  it("todo serviço vigiado tem texto próprio", () => {
    for (const service of [
      "bff",
      "ai-orchestrator",
      "scheduling-service",
      "evolution-go",
      "platform-whatsapp",
    ] as const) {
      const [condition] = conditionsOf(snapshot({ probes: [down(service)] }));
      expect(ADMIN_CONDITIONS[condition!.key].title).toBeTruthy();
    }
  });

  it("o e-mail diz o problema e, depois, que ele terminou", () => {
    const condition = ADMIN_CONDITIONS["openai-credit"];
    expect(incidentEmail(condition, null, "opened")).toMatchObject({
      subject: "Atenção: O crédito da OpenAI acabou",
    });
    const closed = incidentEmail(condition, null, "closed");
    expect(closed.subject).toBe("Resolvido: O crédito da OpenAI acabou");
    expect(closed.text).not.toContain(condition.advice);
  });
});

describe("saldo estimado da OpenAI", () => {
  const reading = {
    amountUsd: 5,
    readAt: "2026-12-20T00:00:00Z",
    createdBy: "admin@example.invalid",
  };

  it("é a última leitura menos o que a plataforma gastou depois", () => {
    expect(estimateBalance(reading, 1.5, 1.75)).toMatchObject({
      dailyAverageUsd: 0.25,
      estimatedUsd: 3.5,
      daysLeft: 14,
      low: false,
    });
  });

  it("acusa pouco saldo por valor e por dias que restam", () => {
    expect(estimateBalance(reading, 4.2, 0).low).toBe(true);
    expect(estimateBalance(reading, 1, 7).low).toBe(true);
  });

  it("sem leitura, ou sem a IA, não inventa número", () => {
    expect(estimateBalance(null, 1, 1)).toMatchObject({
      estimatedUsd: null,
      low: false,
    });
    expect(estimateBalance(reading, null, 1)).toMatchObject({
      estimatedUsd: null,
      low: false,
    });
  });

  it("nunca fica negativo", () => {
    expect(estimateBalance(reading, 9, 1).estimatedUsd).toBe(0);
  });
});
