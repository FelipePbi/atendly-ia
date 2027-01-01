/**
 * O histórico pelo cliente de verdade (D-281): a validação da resposta já
 * descartou campo novo uma vez (D-278), e o eval simula a agenda.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { env } from "../../src/config/env.js";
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

it("costume e próximo horário chegam inteiros", async () => {
  const items = [
    {
      customerId: "customer-7",
      name: "Ariane",
      last: { date: "2026-12-19", services: ["Fox"] },
      usual: ["Fox"],
      next: { date: "2027-01-05", startTime: "18:00", services: ["Fox"] },
    },
    { customerId: "c-8", name: null, last: null, usual: null, next: null },
  ];
  const fetched = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ data: { items }, requestId: "request-1" }), {
      headers: { "content-type": "application/json" },
      status: 200,
    }),
  );
  global.fetch = fetched;
  expect(
    await new SchedulingClient().customerHistoryByPhone("5551999990000", {
      tenantId: "tenant-1",
      userId: "user-1",
      requestId: "request-1",
    }),
  ).toEqual(items);
  expect(String(fetched.mock.calls[0]?.[0])).toContain(
    "/internal/customers/history?phone=5551999990000",
  );
});
