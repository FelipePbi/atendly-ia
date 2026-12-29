import { ADMIN_CONDITIONS } from "@avenly-ia/public-api-contract";
import { describe, expect, it } from "vitest";

import { balanceHint, parseUsd } from "@/features/ai/BalanceCard";
import { conditionHref, missingCopy } from "@/lib/copy";
import {
  bucketLabel,
  formatAgo,
  formatDuration,
  formatUptime,
  formatUsd,
  formatUsdAxis,
} from "@/lib/format";
import { parsePeriod, periodSearch } from "@/lib/period";
import { niceCeiling } from "@/ui/Chart";

describe("números", () => {
  it("custo pequeno mostra as casas que importam, e nunca vira zero", () => {
    expect(formatUsd(0)).toBe("US$ 0,00");
    expect(formatUsd(12.5)).toBe("US$ 12,50");
    expect(formatUsd(0.0021)).toBe("US$ 0,0021");
    expect(formatUsd(0.00001)).toBe("menos de US$ 0,0001");
    expect(formatUsdAxis(0.05)).toBe("US$ 0,05");
  });

  it("disponibilidade não arredonda para 100%", () => {
    expect(formatUptime(1)).toBe("100%");
    expect(formatUptime(0.99999)).toBe("99,99%");
  });

  it("duração e tempo passado", () => {
    expect(formatDuration(59)).toBe("59 s");
    expect(formatDuration(5_400)).toBe("1 h 30 min");
    expect(formatDuration(90_000)).toBe("1 d 1 h");
    const now = Date.parse("2026-12-29T12:00:00Z");
    expect(formatAgo("2026-12-29T11:59:30Z", now)).toBe("agora");
    expect(formatAgo("2026-12-28T11:00:00Z", now)).toBe("há 1 dia");
  });

  it("rótulo do ponto segue o tamanho dele", () => {
    expect(bucketLabel("2026-12-28T09:00", "hour")).toBe("9h");
    expect(bucketLabel("2026-12-28T09:00", "hour", true)).toBe("28/12, 9h");
    expect(bucketLabel("2026-12-28", "day")).toBe("28/12");
    expect(bucketLabel("2026-12", "month", true)).toBe("dez de 2026");
  });

  it("o teto do eixo cobre o maior valor e divide ao meio sem quebrar", () => {
    expect(niceCeiling(1)).toBe(2);
    expect(niceCeiling(5)).toBe(6);
    expect(niceCeiling(130)).toBe(200);
    expect(niceCeiling(0.06)).toBeCloseTo(0.1);
    for (let value = 1; value < 500; value += 1) {
      expect(niceCeiling(value)).toBeGreaterThanOrEqual(value);
      expect(niceCeiling(value) % 2).toBe(0);
    }
  });
});

describe("saldo", () => {
  it.each([
    ["3,40", 3.4],
    ["3.40", 3.4],
    ["US$ 1.234,56", 1234.56],
    ["1,234.56", 1234.56],
    ["1.234", 1234],
    ["5", 5],
    ["abc", null],
    ["", null],
  ])("%s vira %s", (text, value) => {
    expect(parseUsd(text)).toBe(value);
  });

  it("explica a conta e quanto dura", () => {
    const hint = balanceHint({
      reading: {
        amountUsd: 5,
        readAt: "2026-12-20T12:00:00Z",
        createdBy: "a@example.invalid",
      },
      spentSinceUsd: 1.5,
      estimatedUsd: 3.5,
      dailyAverageUsd: 0.25,
      daysLeft: 14,
      low: false,
    });
    expect(hint).toContain("Eram US$ 5,00");
    expect(hint).toContain("gastou US$ 1,50");
    expect(hint).toContain("dura 14 dias");
  });
});

describe("período no endereço", () => {
  it("vai e volta sem perder nada", () => {
    for (const search of [
      "",
      "periodo=30d",
      "periodo=custom&de=2026-12-01&ate=2026-12-10",
    ]) {
      expect(periodSearch(parsePeriod(new URLSearchParams(search)))).toBe(
        search,
      );
    }
  });

  it.each([
    "periodo=custom",
    "periodo=custom&de=2026-12-10&ate=2026-12-01",
    "periodo=qualquer",
  ])("%s cai na semana", (search) => {
    expect(parsePeriod(new URLSearchParams(search))).toEqual({ range: "7d" });
  });
});

describe("avisos", () => {
  it("todo problema leva a uma tela que existe", () => {
    for (const key of Object.keys(ADMIN_CONDITIONS)) {
      expect(["/saude", "/ia", "/whatsapp"]).toContain(conditionHref(key));
    }
  });

  it("diz qual serviço não respondeu", () => {
    expect(missingCopy(["ai"])).toMatch(/^O serviço de IA não respondeu/u);
    expect(missingCopy(["ai", "scheduling"])).toContain(
      "o serviço de IA e a agenda",
    );
  });
});
