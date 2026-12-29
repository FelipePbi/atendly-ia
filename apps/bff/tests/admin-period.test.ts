import { describe, expect, it } from "vitest";

import {
  bucketKey,
  periodBuckets,
  previousPeriod,
  resolvePeriod,
} from "../src/modules/admin/period.js";

// 22h30 do dia 28 em São Paulo; em UTC já é dia 29.
const NOW = new Date("2026-12-29T01:30:00.000Z");

describe("período da área administrativa", () => {
  it("1 dia são as últimas 24 horas, de hora em hora", () => {
    const period = resolvePeriod({ range: "1d" }, NOW);
    const buckets = periodBuckets(period);
    expect(buckets).toHaveLength(24);
    expect(buckets[0]).toBe("2026-12-27T23:00");
    expect(buckets.at(-1)).toBe("2026-12-28T22:00");
  });

  it.each([
    ["7d", 7, "2026-12-22"],
    ["30d", 30, "2026-11-29"],
  ] as const)("%s termina hoje no fuso de São Paulo", (range, days, first) => {
    const buckets = periodBuckets(resolvePeriod({ range }, NOW));
    expect(buckets).toHaveLength(days);
    expect(buckets[0]).toBe(first);
    expect(buckets.at(-1)).toBe("2026-12-28");
  });

  it("1 ano são doze meses inteiros, com o atual no fim", () => {
    const buckets = periodBuckets(resolvePeriod({ range: "365d" }, NOW));
    expect(buckets).toHaveLength(12);
    expect(buckets[0]).toBe("2026-01");
    expect(buckets.at(-1)).toBe("2026-12");
  });

  it("personalizado inclui o último dia inteiro e escolhe o tamanho do ponto", () => {
    const week = resolvePeriod(
      { range: "custom", from: "2026-12-01", to: "2026-12-07" },
      NOW,
    );
    expect(week.from.toISOString()).toBe("2026-12-01T03:00:00.000Z");
    expect(week.to.toISOString()).toBe("2026-12-08T03:00:00.000Z");
    expect(periodBuckets(week)).toHaveLength(7);

    const oneDay = resolvePeriod(
      { range: "custom", from: "2026-12-01", to: "2026-12-01" },
      NOW,
    );
    expect(oneDay.bucket).toBe("hour");
    expect(periodBuckets(oneDay)).toHaveLength(24);

    const long = resolvePeriod(
      { range: "custom", from: "2026-01-15", to: "2026-06-10" },
      NOW,
    );
    expect(periodBuckets(long)).toEqual([
      "2026-01",
      "2026-02",
      "2026-03",
      "2026-04",
      "2026-05",
      "2026-06",
    ]);
  });

  it("personalizado que termina hoje para em agora", () => {
    const period = resolvePeriod(
      { range: "custom", from: "2026-12-28", to: "2026-12-28" },
      NOW,
    );
    expect(period.to).toEqual(NOW);
  });

  it.each([
    {},
    { from: "2026-12-01" },
    { from: "2026-12-10", to: "2026-12-01" },
    { from: "2027-01-10", to: "2027-01-12" },
    { from: "2020-01-01", to: "2026-12-01" },
    { from: "2026-13-40", to: "2026-13-41" },
  ])("recusa o personalizado %o", (dates) => {
    expect(() => resolvePeriod({ range: "custom", ...dates }, NOW)).toThrow(
      "Invalid custom period.",
    );
  });

  it("o período anterior tem a mesma duração e encosta neste", () => {
    const period = resolvePeriod({ range: "7d" }, NOW);
    const before = previousPeriod(period);
    expect(before.to).toEqual(period.from);
    expect(before.to.getTime() - before.from.getTime()).toBe(
      period.to.getTime() - period.from.getTime(),
    );
  });

  it("a chave sai no fuso de São Paulo", () => {
    expect(bucketKey(NOW, "hour")).toBe("2026-12-28T22:00");
    expect(bucketKey(NOW, "day")).toBe("2026-12-28");
    expect(bucketKey(new Date("2027-01-01T02:00:00Z"), "month")).toBe(
      "2026-12",
    );
  });
});
