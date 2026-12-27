// @vitest-environment jsdom
/**
 * Pedidos de 2026-12-27: a pergunta rápida da IA com Sim e Não (D-237) e as
 * confirmações, remarcações e cancelamentos das clientes no Início (D-238).
 */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";

import type { Notification, OwnerQuestion } from "@/data";
import { BffHttpError } from "@/data";
import { CustomerNews } from "@/features/dashboard/CustomerNews";
import { notificationCopy } from "@/features/notifications/notificationViews";
import { OwnerQuestionCard } from "@/features/owner-questions/OwnerQuestionCard";

import { expectNoA11yViolations } from "./support/a11y";

const services = vi.hoisted(() => ({
  notifications: { list: vi.fn(), markRead: vi.fn() },
  ownerQuestions: { answer: vi.fn(), list: vi.fn() },
}));

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => services,
}));

const question: OwnerQuestion = {
  contactName: "Ana",
  conversationId: "conv-1",
  createdAt: "2026-12-27T12:00:00.000Z",
  id: "q1",
  question: "Atende depois do horário no dia 10/01, às 20h?",
  replyNo: "Depois das 18h não consigo.",
  replyYes: "Consigo às 20h, sim! Posso marcar?",
  requestedDate: "2027-01-10",
  requestedTime: "20:00",
  topic: "OUTSIDE_HOURS",
};

beforeEach(() => {
  vi.clearAllMocks();
  services.ownerQuestions.answer.mockResolvedValue({
    conversationId: "conv-1",
    delivered: true,
    text: "ok",
  });
});

describe("a pergunta da IA", () => {
  test("Sim mostra a mensagem antes, e libera o dia e a hora pedidos", async () => {
    const user = userEvent.setup();
    const onAnswered = vi.fn();
    const { container } = render(
      <OwnerQuestionCard onAnswered={onAnswered} question={question} />,
    );
    expect(screen.getByRole("article", { name: "Pergunta de Ana" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Sim" }));
    expect(services.ownerQuestions.answer).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Mensagem que ela vai receber")).toHaveValue(
      question.replyYes,
    );
    await expectNoA11yViolations(container);
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(services.ownerQuestions.answer).toHaveBeenCalledWith("q1", {
      answer: "YES",
      date: "2027-01-10",
      startTime: "20:00",
      text: question.replyYes,
    });
    await waitFor(() => expect(onAnswered).toHaveBeenCalledWith("q1"));
  });

  test("Não manda a negativa editada, sem liberar horário", async () => {
    const user = userEvent.setup();
    render(<OwnerQuestionCard onAnswered={vi.fn()} question={question} />);
    await user.click(screen.getByRole("button", { name: "Não" }));
    expect(screen.queryByLabelText("Dia")).not.toBeInTheDocument();
    const text = screen.getByLabelText("Mensagem que ela vai receber");
    await user.clear(text);
    await user.type(text, "Hoje não dá");
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(services.ownerQuestions.answer).toHaveBeenCalledWith("q1", {
      answer: "NO",
      text: "Hoje não dá",
    });
  });

  test("outra hora muda a mensagem, e horário ocupado deixa a pergunta aberta", async () => {
    const user = userEvent.setup();
    const onAnswered = vi.fn();
    services.ownerQuestions.answer.mockRejectedValue(
      new BffHttpError({
        code: "UPSTREAM_ERROR",
        details: { upstreamCode: "SLOT_UNAVAILABLE" },
        message: "x",
        requestId: "r",
        status: 409,
      }),
    );
    render(<OwnerQuestionCard onAnswered={onAnswered} question={question} />);
    await user.click(screen.getByRole("button", { name: "Sim" }));
    const time = screen.getByLabelText("Hora");
    await user.clear(time);
    await user.type(time, "19:00");
    expect(screen.getByLabelText("Mensagem que ela vai receber")).toHaveValue(
      "Consigo te atender no dia 10/01 às 19:00. Posso marcar?",
    );
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Já tem atendimento nesse horário",
    );
    expect(onAnswered).not.toHaveBeenCalled();
  });

  test("fiado não pede dia nem hora", async () => {
    const user = userEvent.setup();
    render(
      <OwnerQuestionCard
        onAnswered={vi.fn()}
        question={{ ...question, requestedDate: null, requestedTime: null, topic: "PAYMENT" }}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Sim" }));
    expect(screen.queryByLabelText("Hora")).not.toBeInTheDocument();
  });
});

function notification(kind: Notification["kind"], id: string): Notification {
  return {
    id,
    kind,
    level: "INFO",
    occurredAt: "2026-12-27T12:00:00.000Z",
    payload: {
      customerName: "Ana",
      date: "2027-01-10",
      service: "Corte",
      startTime: "10:00",
    },
    readAt: null,
    resolvedAt: null,
    shape: "EVENT",
    subjectId: "appt-1",
  };
}

describe("novidades das clientes", () => {
  test("mostra só o que a cliente fez, e marca como visto", async () => {
    const user = userEvent.setup();
    const onRead = vi.fn();
    services.notifications.list.mockResolvedValue({
      items: [
        notification("CUSTOMER_CONFIRMED", "n1"),
        notification("CUSTOMER_RESCHEDULED", "n2"),
        notification("IMPORT_COMPLETED", "n3"),
      ],
    });
    services.notifications.markRead.mockResolvedValue({});
    render(<CustomerNews onRead={onRead} />);
    expect(
      await screen.findByText("Ana confirmou que vem: Corte, 10/01 às 10:00."),
    ).toBeVisible();
    expect(
      screen.getByText("Ana remarcou. Agora é Corte, 10/01 às 10:00."),
    ).toBeVisible();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Já vi" }));
    expect(services.notifications.markRead).toHaveBeenCalledWith({
      ids: ["n1", "n2"],
    });
    await waitFor(() => expect(onRead).toHaveBeenCalled());
  });

  test("a pergunta na central leva à conversa", () => {
    const copy = notificationCopy({
      ...notification("OWNER_QUESTION", "n4"),
      payload: {
        contactName: "Ana",
        conversationId: "conv-1",
        question: "Atende às 20h?",
      },
    });
    expect(copy).toMatchObject({
      description: "Ana quer saber: Atende às 20h?",
      href: "/conversas/conv-1",
    });
  });
});
