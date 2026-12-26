import { describe, expect, test } from "vitest";

import type { Notification } from "@/data";
import {
  notificationCopy,
  unreadNotificationsLabel,
} from "@/features/notifications/notificationViews";

/** Revisão de 2026-12-25: a central só afirma o que de fato aconteceu. */
const now = new Date(2026, 11, 25, 12, 0);
const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();

function copy(overrides: Partial<Notification>, aiOn = false) {
  return notificationCopy(
    {
      id: "n",
      kind: "REMINDER_FAILED",
      level: "ATTENTION",
      occurredAt: at(25, 9),
      payload: {},
      readAt: null,
      resolvedAt: null,
      shape: "EVENT",
      subjectId: "ag-1",
      ...overrides,
    },
    { aiOn, now },
  );
}

const visit = { date: "2027-01-06", service: "Manicure", startTime: "17:30" };

describe("falha de envio", () => {
  test("cancelamento que a cliente não soube não parece um lembrete comum", () => {
    expect(
      copy({
        payload: { ...visit, cancelled: true, customerName: "Karina Lopes", kind: "CHANGE_NOTICE", reason: "TRANSPORT_FAILED" },
      }),
    ).toMatchObject({
      description:
        "Karina Lopes pode não saber que o horário foi cancelado: Manicure, 06/01 às 17:30. Avise por mensagem.",
      href: "/agenda/agendamento?id=ag-1",
      title: "Cancelamento não avisado",
    });
  });

  test("a mudança que não foi avisada também tem título próprio", () => {
    expect(copy({ payload: { ...visit, cancelled: false, customerName: "Karina Lopes", kind: "CHANGE_NOTICE" } })).toMatchObject({
      description:
        "Karina Lopes pode não saber da mudança no agendamento: Manicure, 06/01 às 17:30. Avise por mensagem.",
      title: "Mudança não avisada",
    });
  });

  test("o lembrete diz de quem é, sem 'canal' e sem afirmar falha incerta", () => {
    const payload = { ...visit, customerName: "Isabela Moura", kind: "REMINDER" };
    expect(copy({ payload: { ...payload, reason: "TRANSPORT_FAILED" } })).toMatchObject({
      description: "Isabela Moura · Manicure, 06/01 às 17:30. O WhatsApp recusou o envio.",
      title: "Lembrete não enviado",
    });
    expect(copy({ payload: { ...payload, reason: "TRANSPORT_UNKNOWN" } })).toMatchObject({
      description:
        "Isabela Moura · Manicure, 06/01 às 17:30. Não deu para confirmar se a mensagem chegou.",
      title: "Lembrete sem confirmação",
    });
  });

  test("linha antiga, sem esses dados, continua legível", () => {
    expect(copy({ payload: { kind: "REMINDER", reason: "CHANNEL_NOT_CONNECTED" } }).description).toBe(
      "O WhatsApp estava desconectado.",
    );
    expect(copy({ payload: { kind: "REMINDER", reason: "MOTIVO_NOVO" } }).description).toBe(
      "Não foi possível enviar o lembrete.",
    );
  });
});

describe("condições", () => {
  const down = { kind: "WHATSAPP_DISCONNECTED", shape: "CONDITION" } as const;

  test("só cita a IA quando ela está ligada", () => {
    expect(copy(down, true).description).toBe("Reconecte o WhatsApp para a IA voltar a responder.");
    expect(copy(down).description).not.toContain("IA");
    expect(copy({ ...down, resolvedAt: at(25, 10) }, true).description).toBe(
      "Resolvido às 10:00 · WhatsApp reconectado.",
    );
  });

  test("resolvida em outro dia diz o dia", () => {
    const outcome = (occurred: string, resolvedAt: string) =>
      copy({ ...down, occurredAt: occurred, resolvedAt }).description;
    expect(outcome(at(24, 18), at(25, 9))).toMatch(/^Resolvido hoje às 09:00/);
    expect(outcome(at(23, 18), at(24, 9))).toMatch(/^Resolvido ontem às 09:00/);
    expect(outcome(at(19, 18), at(20, 9))).toMatch(/^Resolvido em 20\/12 às 09:00/);
  });

  test("a espera que acabou não vira 'atendida'", () => {
    expect(
      copy({ kind: "CUSTOMER_WAITING_HUMAN", resolvedAt: at(25, 10), shape: "CONDITION" }).description,
    ).toBe("Resolvido às 10:00 · não está mais aguardando você.");
  });

  test("a configuração pendente leva à tela dela; várias, à lista", () => {
    const href = (...issues: string[]) =>
      copy({ kind: "SETUP_INCOMPLETE", payload: { issues }, shape: "CONDITION" }).href;
    expect(href("AVAILABILITY_REQUIRED")).toBe("/configuracoes/disponibilidade");
    expect(href("BUSINESS_ADDRESS_REQUIRED", "BUSINESS_PROFILE_INCOMPLETE")).toBe("/configuracoes/negocio");
    expect(href("AVAILABILITY_REQUIRED", "ACTIVE_SERVICE_REQUIRED")).toBe("/configuracoes");
    expect(href("PENDENCIA_NOVA")).toBe("/configuracoes");
  });
});

test("o sino concorda em número", () => {
  expect([1, 2].map(unreadNotificationsLabel)).toEqual(["1 não lida", "2 não lidas"]);
});
