import "../unit/support/test-env.js";

import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client.js";
import { customerHistoryByPhone } from "../../src/modules/customers/customer-history.js";
import { resetTenant } from "./support/reset-tenant.js";

/**
 * Histórico que a IA recebe (D-281). Em 31/12/2026 uma cliente com 32 visitas
 * importadas ouviu "qual serviço?", porque só valia o que a IA tinha marcado.
 */

const connectionString = process.env.SCHEDULING_TEST_DATABASE_URL?.trim();
const tenantId = "history-tenant";
const otherTenantId = "history-other-tenant";
const PHONE = "5551988887777";
const NOW = new Date("2026-12-31T12:05:00Z");

describe.skipIf(!connectionString)("histórico por telefone", () => {
  let prisma: PrismaClient;
  let ana: string;

  async function service(name: string, data: object = {}) {
    const created = await prisma.service.create({
      data: {
        tenantId,
        name,
        durationMinutes: 60,
        priceType: "FIXED",
        price: 91.37,
        ...data,
      },
    });
    return created.id;
  }
  async function book(
    startAt: string,
    serviceId: string,
    status = "COMPLETED",
    customerId = ana,
  ) {
    const start = new Date(startAt);
    await prisma.appointment.create({
      data: {
        tenantId,
        customerId,
        source: "INTEGRATION",
        startAt: start,
        endAt: new Date(start.getTime() + 3_600_000),
        status,
        createdBy: "import",
        items: {
          create: [
            {
              service: { connect: { tenantId_id: { tenantId, id: serviceId } } },
              serviceNameSnapshot: "Nome antigo",
              priceTypeSnapshot: "FIXED",
              priceSnapshot: 91.37,
            },
          ],
        },
      },
    });
  }
  const read = (phone = PHONE, tenant = tenantId) =>
    customerHistoryByPhone(prisma, tenant, phone, {
      timezone: "America/Sao_Paulo",
      now: NOW,
    });

  beforeAll(() => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  });
  afterAll(async () => {
    await resetTenant(prisma, tenantId);
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    await resetTenant(prisma, tenantId);
    ana = (
      await prisma.customer.create({
        data: { tenantId, name: "Ana", phone: PHONE, normalizedPhone: PHONE },
      })
    ).id;
  });

  it("acha o costume importado e o próximo horário, mesmo sem o 9 no número", async () => {
    const fox = await service("Manutenção Efeito Fox");
    const apply = await service("Aplicação Fox eyes");
    await book("2026-10-24T12:00:00Z", apply);
    await book("2026-11-14T14:00:00Z", fox);
    await book("2026-11-28T17:30:00Z", fox);
    await book("2026-12-19T13:00:00Z", fox);
    await book("2027-01-05T21:00:00Z", fox, "CONFIRMED");
    await book("2027-01-02T21:00:00Z", fox, "CANCELLED");

    expect(await read("555188887777")).toEqual([
      {
        customerId: ana,
        name: "Ana",
        last: { date: "2026-12-19", services: ["Manutenção Efeito Fox"] },
        usual: ["Manutenção Efeito Fox"],
        next: {
          date: "2027-01-05",
          startTime: "18:00",
          services: ["Manutenção Efeito Fox"],
        },
      },
    ]);
  });

  it("falta, serviço fora do catálogo e serviço discreto não viram palpite", async () => {
    const old = await service("Saiu do catálogo", { active: false });
    const discreet = await service("Discreto", { discreet: true });
    const design = await service("Design");
    await book("2026-10-01T12:00:00Z", design);
    await book("2026-11-01T12:00:00Z", old);
    await book("2026-11-20T12:00:00Z", discreet);
    await book("2026-12-01T12:00:00Z", old, "NO_SHOW");
    await book("2027-01-05T21:00:00Z", discreet, "CONFIRMED");

    const [person] = await read();
    expect(person?.last).toEqual({ date: "2026-10-01", services: ["Design"] });
    expect(person?.usual).toBeNull();
    expect(person?.next?.services).toEqual([]);
  });

  it("não atravessa negócios nem inventa pessoa", async () => {
    expect(await read(PHONE, otherTenantId)).toEqual([]);
    expect(await read("5551911112222")).toEqual([]);
  });
});
