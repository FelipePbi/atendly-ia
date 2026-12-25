import { describe, expect, it, vi } from "vitest";

import { PlatformConnectionWatch } from "../../src/modules/channel/platform/PlatformConnectionWatch.js";

/**
 * O numero oficial da Avenly caiu em 25/12/2026 sem ninguem saber, e todo
 * teste real passou a falhar.
 */
describe("vigia do numero da plataforma", () => {
  function subject(states: Array<boolean | null>) {
    let now = 0;
    const logger = { info: vi.fn(), error: vi.fn() };
    const isConnected = vi.fn(async () => states.shift() ?? null);
    const watch = new PlatformConnectionWatch(
      { isConnected },
      logger,
      { intervalMs: 1000, repeatAlertMs: 60_000 },
      () => now,
    );
    return { logger, watch, advance: (ms: number) => (now += ms) };
  }

  it("avisa quando cai, uma vez por hora configurada, e quando volta", async () => {
    const { advance, logger, watch } = subject([true, false, false, false, true]);
    await watch.check();
    expect(logger.error).not.toHaveBeenCalled();
    await watch.check();
    await watch.check();
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error.mock.calls[0]?.[0]).toEqual({
      alert: "PLATFORM_WHATSAPP_OFFLINE",
    });
    advance(60_000);
    await watch.check();
    expect(logger.error).toHaveBeenCalledTimes(2);
    await watch.check();
    expect(logger.info).toHaveBeenCalledTimes(1);
  });

  it("transporte fora do ar nao vira alerta de numero caido", async () => {
    const { logger, watch } = subject([null, null]);
    await watch.check();
    await watch.check();
    expect(logger.error).not.toHaveBeenCalled();
  });
});
