/**
 * Retrospectiva pelo cliente de verdade (D-278). Em 31/12/2026 a agenda mandava
 * de quem é a página, a validação da resposta descartava o campo e a cliente
 * ficava sem o link. O teste da conversa simula a agenda e não via isso.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { env } from "../../src/config/env.js";
import { recapReply } from "../../src/modules/loyalty/recap-request.js";
import { SchedulingClient } from "../../src/modules/scheduling-service/client.js";

const originalToken = env.SCHEDULING_SERVICE_COMMAND_TOKEN;
const originalFetch = global.fetch;

beforeEach(() => {
  env.SCHEDULING_SERVICE_COMMAND_TOKEN = "test-command-token";
});
afterEach(() => {
  env.SCHEDULING_SERVICE_COMMAND_TOKEN = originalToken;
  global.fetch = originalFetch;
});

it("de quem é a página chega até a resposta com o link", async () => {
  const data = { year: 2026, customerId: null, areaCustomerId: "customer-9" };
  global.fetch = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ data, requestId: "request-1" }), {
      headers: { "content-type": "application/json" },
      status: 200,
    }),
  );
  const recap = await new SchedulingClient().recapByPhone("5551999990000", {
    tenantId: "tenant-1",
    userId: "user-1",
    requestId: "request-1",
  });
  expect(recap).toEqual(data);
  expect(recapReply(recap!)).toContain("[link do cartao]");
});
