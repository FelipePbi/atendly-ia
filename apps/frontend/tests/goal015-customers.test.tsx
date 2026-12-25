// @vitest-environment jsdom
/**
 * Goal015 (WU-07): provas renderizadas do domínio de Clientes.
 *
 * Cobre o que só um DOM de verdade mostra: cliente sem nome e sem telefone
 * não vira dado inventado; observação, tag e memória nascem sem autorização
 * de uso pela IA e só mudam por ação explícita; a agenda do perfil é pedida
 * sempre por `customerId`, nunca por `customerPhone`, mesmo quando duas
 * pessoas compartilham o mesmo número; e o número compartilhado no cadastro
 * exige escolha explícita entre um cadastro existente ou uma pessoa nova.
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import type {
  CalendarState,
  Customer,
  CustomerDetail,
  CustomerNote,
  CustomerTag,
} from "@/data";
import { CustomerMemory } from "@/features/customers/CustomerMemory";
import { CustomerNotes } from "@/features/customers/CustomerNotes";
import { CustomerTags } from "@/features/customers/CustomerTags";
import { ProductCustomersScreen } from "@/features/customers/ProductCustomersScreen";
import { ShellConfigProvider } from "@/shared/layout/ShellConfig";

import { expectNoA11yViolations } from "./support/a11y";

const push = vi.fn();
const replace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
}));

const customersList = vi.fn();
const customersGet = vi.fn();
const customersCreate = vi.fn();
const customersListCandidatesByPhone = vi.fn();
const customersListMemory = vi.fn();
const customersCreateMemory = vi.fn();
const customersSetMemoryPermission = vi.fn();
const customersCreateNote = vi.fn();
const customersSetNoteAuthorization = vi.fn();
const customersCreateTag = vi.fn();
const customersSetTagAuthorization = vi.fn();
const calendarGetCalendar = vi.fn();
const calendarListAppointments = vi.fn();

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    calendar: {
      getCalendar: calendarGetCalendar,
      listAppointments: calendarListAppointments,
    },
    conversations: { list: () => Promise.resolve([]) },
    customers: {
      create: customersCreate,
      createMemory: customersCreateMemory,
      createNote: customersCreateNote,
      createTag: customersCreateTag,
      get: customersGet,
      list: customersList,
      listCandidatesByPhone: customersListCandidatesByPhone,
      listMemory: customersListMemory,
      setMemoryPermission: customersSetMemoryPermission,
      setNoteAuthorization: customersSetNoteAuthorization,
      setTagAuthorization: customersSetTagAuthorization,
    },
  }),
}));

function customerFixture(overrides: Partial<Customer> = {}): Customer {
  return {
    id: "c1",
    name: "Marina Duarte",
    phone: "11999990000",
    ...overrides,
  };
}

function customerDetailFixture(
  overrides: Partial<CustomerDetail> = {},
): CustomerDetail {
  return {
    id: "c1",
    name: "Marina Duarte",
    notes: [],
    phone: "11999990000",
    primaryGuardian: null,
    tags: [],
    ...overrides,
  };
}

function calendarStateFixture(
  overrides: Partial<CalendarState> = {},
): CalendarState {
  return {
    capabilities: {
      createAppointments: true,
      manageAvailability: true,
      manageCustomers: true,
      manageServices: true,
      migrate: true,
    },
    integration: null,
    source: "AVENLY",
    timezone: "America/Sao_Paulo",
    ...overrides,
  };
}

beforeEach(() => {
  push.mockReset();
  replace.mockReset();
  customersList.mockReset();
  customersGet.mockReset();
  customersCreate.mockReset();
  customersListCandidatesByPhone.mockReset();
  customersListMemory.mockReset();
  customersCreateMemory.mockReset();
  customersSetMemoryPermission.mockReset();
  customersCreateNote.mockReset();
  customersSetNoteAuthorization.mockReset();
  customersCreateTag.mockReset();
  customersSetTagAuthorization.mockReset();
  calendarGetCalendar.mockReset();
  calendarListAppointments.mockReset();
  // A aba do perfil (Goal075) vive no endereço; sem isto, a aba escolhida
  // por um teste vaza para o próximo.
  window.history.replaceState({}, "", "/clientes");
});

/** O responsável principal abre pelo menu ⋯ do perfil, numa janela (2026-10-16). */
async function openGuardianPanel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole("button", { name: "Mais ações do cliente" }),
  );
  await user.click(
    screen.getByRole("menuitem", { name: "Responsável principal" }),
  );
  return screen.getByRole("dialog", { name: "Responsável principal" });
}

describe("cliente sem nome e sem telefone não vira dado inventado", () => {
  test("a lista mostra a copy real do produto, não um placeholder fabricado", async () => {
    customersList.mockResolvedValue({
      items: [customerFixture({ name: null, phone: null })],
      managedExternally: false,
      source: "AVENLY",
    });
    render(
      <ShellConfigProvider>
        <ProductCustomersScreen scenario="list" />
      </ShellConfigProvider>,
    );

    expect(await screen.findByText("Cliente sem nome")).toBeVisible();
    expect(screen.getByText("Telefone não informado")).toBeVisible();
    expect(screen.queryByText(/null|undefined/i)).not.toBeInTheDocument();
  });

  test("o perfil mostra a mesma copy real, sem inventar nome ou telefone", async () => {
    customersGet.mockResolvedValue(
      customerDetailFixture({ name: null, phone: null }),
    );
    calendarGetCalendar.mockResolvedValue(calendarStateFixture());
    calendarListAppointments.mockResolvedValue([]);
    customersListMemory.mockResolvedValue([]);
    const { container } = render(
      <ShellConfigProvider>
        <ProductCustomersScreen customerId="c1" scenario="detail" />
      </ShellConfigProvider>,
    );

    expect(
      await screen.findByRole("heading", { name: "Cliente sem nome" }),
    ).toBeVisible();
    expect(screen.getByText("Telefone não informado")).toBeVisible();
    expect(container.textContent).not.toMatch(/null|undefined/i);
  });
});

describe("autorização de uso pela IA nasce negada e só muda por ação explícita", () => {
  function NotesHarness() {
    const [notes, setNotes] = useState<CustomerNote[]>([]);
    const [draft, setDraft] = useState<string | null>(null);
    return (
      <CustomerNotes
        customerId="c1"
        draft={draft}
        notes={notes}
        onChange={setNotes}
        onDraft={setDraft}
      />
    );
  }

  function TagsHarness() {
    const [tags, setTags] = useState<CustomerTag[]>([]);
    return <CustomerTags customerId="c1" onChange={setTags} tags={tags} />;
  }

  test("observação: criada não autorizada, autoriza só ao clicar em 'Autorizar uso pela IA'", async () => {
    customersCreateNote.mockResolvedValue({
      aiAuthorized: false,
      authorizedAt: null,
      authorizedBy: null,
      body: "Prefere atendimento à tarde",
      createdAt: "2026-09-01T10:00:00Z",
      createdBy: "professional-1",
      id: "note-1",
      updatedAt: "2026-09-01T10:00:00Z",
    });
    const user = userEvent.setup();
    render(<NotesHarness />);

    await user.click(screen.getByRole("button", { name: "Nova observação" }));
    await user.type(
      screen.getByLabelText("Observação"),
      "Prefere atendimento à tarde",
    );
    await user.click(screen.getByRole("button", { name: "Salvar observação" }));

    const noteBox = await screen.findByRole("checkbox", {
      name: "A IA pode usar esta informação",
    });
    expect(noteBox).not.toBeChecked();
    expect(customersCreateNote).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ body: "Prefere atendimento à tarde" }),
    );

    customersSetNoteAuthorization.mockResolvedValue({
      aiAuthorized: true,
      authorizedAt: "2026-09-01T10:05:00Z",
      authorizedBy: "professional-1",
      body: "Prefere atendimento à tarde",
      createdAt: "2026-09-01T10:00:00Z",
      createdBy: "professional-1",
      id: "note-1",
      updatedAt: "2026-09-01T10:05:00Z",
    });
    await user.click(noteBox);
    await waitFor(() => expect(noteBox).toBeChecked());
    expect(customersSetNoteAuthorization).toHaveBeenCalledWith(
      "c1",
      "note-1",
      true,
    );
  });

  test("tag: criada não autorizada, autoriza só ao clicar em 'Autorizar uso pela IA'", async () => {
    customersCreateTag.mockResolvedValue({
      aiAuthorized: false,
      authorizedAt: null,
      authorizedBy: null,
      createdAt: "2026-09-01T10:00:00Z",
      createdBy: "professional-1",
      id: "tag-1",
      label: "prefere horário da manhã",
      updatedAt: "2026-09-01T10:00:00Z",
    });
    const user = userEvent.setup();
    render(<TagsHarness />);

    await user.click(screen.getByRole("button", { name: "Adicionar tag" }));
    await user.type(screen.getByLabelText("Tag"), "prefere horário da manhã");
    await user.click(screen.getByRole("button", { name: "Criar tag" }));

    const tagBox = await screen.findByRole("checkbox", {
      name: "IA pode usar a tag prefere horário da manhã",
    });
    expect(tagBox).not.toBeChecked();
    expect(screen.getByText("só você")).toBeVisible();
    expect(customersCreateTag).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ label: "prefere horário da manhã" }),
    );

    customersSetTagAuthorization.mockResolvedValue({
      aiAuthorized: true,
      authorizedAt: "2026-09-01T10:05:00Z",
      authorizedBy: "professional-1",
      createdAt: "2026-09-01T10:00:00Z",
      createdBy: "professional-1",
      id: "tag-1",
      label: "prefere horário da manhã",
      updatedAt: "2026-09-01T10:05:00Z",
    });
    await user.click(tagBox);
    await waitFor(() => expect(tagBox).toBeChecked());
    expect(screen.getByText("IA pode usar")).toBeVisible();
    expect(customersSetTagAuthorization).toHaveBeenCalledWith(
      "c1",
      "tag-1",
      true,
    );
  });

  // Revisão de 2026-12-25: criar "noiva" de novo mostrava a tag duas vezes.
  test("tag repetida, com outra maiúscula ou acento, não entra de novo", async () => {
    customersCreateTag.mockResolvedValue({
      aiAuthorized: false,
      authorizedAt: null,
      authorizedBy: null,
      createdAt: "2026-09-01T10:00:00Z",
      createdBy: "professional-1",
      id: "tag-1",
      label: "Indicação",
      updatedAt: "2026-09-01T10:00:00Z",
    });
    const user = userEvent.setup();
    render(<TagsHarness />);
    for (const label of ["Indicação", "indicacao"]) {
      await user.click(screen.getByRole("button", { name: "Adicionar tag" }));
      await user.type(screen.getByLabelText("Tag"), label);
      await user.click(screen.getByRole("button", { name: "Criar tag" }));
    }

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A tag “Indicação” já está nesta cliente.",
    );
    expect(customersCreateTag).toHaveBeenCalledTimes(1);
    expect(
      screen.getAllByRole("button", { name: /Remover tag/ }),
    ).toHaveLength(1);
  });

  test("memória: criada não autorizada, autoriza só ao clicar em 'Autorizar uso pela IA'", async () => {
    customersListMemory.mockResolvedValue([]);
    customersCreateMemory.mockResolvedValue({
      aiAllowed: false,
      confidence: null,
      customerId: "c1",
      id: "memory-1",
      kind: "OBSERVATION",
      lastReinforcedAt: null,
      observedAt: "2026-09-01T10:00:00Z",
      origin: "PROFESSIONAL",
      removedAt: null,
      removedBy: null,
      sourceConversationId: null,
      sourceMessageIds: [],
      supersededById: null,
      value: "Prefere atendimentos no fim da tarde",
    });
    const user = userEvent.setup();
    render(<CustomerMemory customerId="c1" />);

    await user.click(
      screen.getByRole("button", { name: "Cadastrar preferência" }),
    );
    await user.type(
      screen.getByLabelText("Descrição"),
      "Prefere atendimentos no fim da tarde",
    );
    await user.click(screen.getByRole("button", { name: "Salvar preferência" }));

    expect(await screen.findByText("IA não autorizada a usar")).toBeVisible();
    expect(customersCreateMemory).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({
        value: "Prefere atendimentos no fim da tarde",
      }),
    );

    customersSetMemoryPermission.mockResolvedValue({
      aiAllowed: true,
      confidence: null,
      customerId: "c1",
      id: "memory-1",
      kind: "OBSERVATION",
      lastReinforcedAt: null,
      observedAt: "2026-09-01T10:00:00Z",
      origin: "PROFESSIONAL",
      removedAt: null,
      removedBy: null,
      sourceConversationId: null,
      sourceMessageIds: [],
      supersededById: null,
      value: "Prefere atendimentos no fim da tarde",
    });
    await user.click(
      screen.getByRole("button", { name: "Autorizar uso pela IA" }),
    );
    expect(await screen.findByText("IA autorizada a usar")).toBeVisible();
    expect(customersSetMemoryPermission).toHaveBeenCalledWith(
      "c1",
      "memory-1",
      true,
    );
  });
});

describe("na Agenda Avenly, a agenda do perfil pede por customerId", () => {
  test("a requisição emitida carrega customerId e não carrega customerPhone", async () => {
    customersGet.mockResolvedValue(customerDetailFixture({ id: "c1" }));
    calendarGetCalendar.mockResolvedValue(calendarStateFixture());
    calendarListAppointments.mockResolvedValue([]);
    customersListMemory.mockResolvedValue([]);
    const user = userEvent.setup();
    render(
      <ShellConfigProvider>
        <ProductCustomersScreen customerId="c1" scenario="detail" />
      </ShellConfigProvider>,
    );

    await screen.findByRole("heading", { name: "Marina Duarte" });
    // A agenda do cliente vive na aba "Atendimentos" (Goal075).
    await user.click(screen.getByRole("tab", { name: "Atendimentos" }));
    expect(calendarListAppointments).toHaveBeenCalledTimes(1);
    const [query] = calendarListAppointments.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(query.customerId).toBe("c1");
    expect(query).not.toHaveProperty("customerPhone");
  });

  test("dois clientes com o mesmo telefone geram chamadas distintas, cada uma pelo próprio customerId", async () => {
    calendarGetCalendar.mockResolvedValue(calendarStateFixture());
    calendarListAppointments.mockResolvedValue([]);
    customersListMemory.mockResolvedValue([]);
    const user = userEvent.setup();

    customersGet.mockResolvedValueOnce(
      customerDetailFixture({
        id: "c1",
        name: "Marina Duarte",
        phone: "11999990000",
      }),
    );
    const first = render(
      <ShellConfigProvider>
        <ProductCustomersScreen customerId="c1" scenario="detail" />
      </ShellConfigProvider>,
    );
    await screen.findByRole("heading", { name: "Marina Duarte" });
    await user.click(screen.getByRole("tab", { name: "Atendimentos" }));
    first.unmount();

    customersGet.mockResolvedValueOnce(
      customerDetailFixture({
        id: "c2",
        name: "Bruno Alves",
        phone: "11999990000",
      }),
    );
    render(
      <ShellConfigProvider>
        <ProductCustomersScreen customerId="c2" scenario="detail" />
      </ShellConfigProvider>,
    );
    await screen.findByRole("heading", { name: "Bruno Alves" });
    await user.click(screen.getByRole("tab", { name: "Atendimentos" }));

    expect(calendarListAppointments).toHaveBeenCalledTimes(2);
    const [firstQuery, secondQuery] = calendarListAppointments.mock
      .calls as Array<[Record<string, unknown>]>;
    expect(firstQuery[0].customerId).toBe("c1");
    expect(secondQuery[0].customerId).toBe("c2");
    expect(firstQuery[0]).not.toHaveProperty("customerPhone");
    expect(secondQuery[0]).not.toHaveProperty("customerPhone");
  });
});

describe("número compartilhado no cadastro exige escolha explícita", () => {
  test("cadastros existentes com o mesmo telefone aparecem como candidatos; a nova pessoa só é criada por ação explícita", async () => {
    calendarGetCalendar.mockResolvedValue(calendarStateFixture());
    customersListCandidatesByPhone.mockResolvedValue({
      items: [
        customerFixture({
          id: "c1",
          name: "Marina Duarte",
          phone: "11999990000",
        }),
        customerFixture({
          id: "c2",
          name: "Bruno Alves",
          phone: "11999990000",
        }),
      ],
      managedExternally: false,
      source: "AVENLY",
    });
    customersCreate.mockResolvedValue(
      customerFixture({ id: "c3", name: "Cliente Novo", phone: "11999990000" }),
    );

    const user = userEvent.setup();
    render(
      <ShellConfigProvider>
        <ProductCustomersScreen scenario="new" />
      </ShellConfigProvider>,
    );

    await user.type(await screen.findByLabelText("Nome"), "Cliente Novo");
    await user.type(
      screen.getByLabelText("Telefone (opcional)"),
      "11999990000",
    );
    await user.click(screen.getByRole("button", { name: "Salvar cliente" }));

    expect(
      await screen.findByText(/Encontramos 2 cadastros com o telefone/),
    ).toBeVisible();
    const candidateList = screen.getByRole("list", {
      name: "Cadastros com este telefone",
    });
    expect(within(candidateList).getByText("Marina Duarte")).toBeVisible();
    expect(within(candidateList).getByText("Bruno Alves")).toBeVisible();
    expect(customersCreate).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("button", {
        name: "Cadastrar Cliente Novo como nova pessoa",
      }),
    );
    expect(customersCreate).toHaveBeenCalledWith({
      name: "Cliente Novo",
      phone: "11999990000",
    });
    expect(replace).toHaveBeenCalledWith("/clientes/detalhes?id=c3");
  });

  test("'Revisar dados' preserva o nome e o telefone já digitados", async () => {
    calendarGetCalendar.mockResolvedValue(calendarStateFixture());
    customersListCandidatesByPhone.mockResolvedValue({
      items: [
        customerFixture({
          id: "c1",
          name: "Marina Duarte",
          phone: "11999990000",
        }),
      ],
      managedExternally: false,
      source: "AVENLY",
    });

    const user = userEvent.setup();
    render(
      <ShellConfigProvider>
        <ProductCustomersScreen scenario="new" />
      </ShellConfigProvider>,
    );

    await user.type(await screen.findByLabelText("Nome"), "Cliente Novo");
    await user.type(
      screen.getByLabelText("Telefone (opcional)"),
      "11999990000",
    );
    await user.click(screen.getByRole("button", { name: "Salvar cliente" }));

    await screen.findByText(/Encontramos 1 cadastro com o telefone/);
    await user.click(screen.getByRole("button", { name: "Revisar dados" }));

    expect(screen.getByLabelText("Nome")).toHaveValue("Cliente Novo");
    expect(screen.getByLabelText("Telefone (opcional)")).toHaveValue(
      "+55 (11) 99999-0000",
    );
  });
});

describe("acessibilidade das telas novas de Clientes", () => {
  test("lista de clientes com dados não acusa violação de axe", async () => {
    customersList.mockResolvedValue({
      items: [
        customerFixture({ id: "c1" }),
        customerFixture({ id: "c2", name: null, phone: null }),
      ],
      managedExternally: false,
      source: "AVENLY",
    });
    const { container } = render(
      <ShellConfigProvider>
        <ProductCustomersScreen scenario="list" />
      </ShellConfigProvider>,
    );
    await screen.findByText("Marina Duarte");
    await expectNoA11yViolations(container);
  });

  test("formulário de novo cliente não acusa violação de axe", async () => {
    calendarGetCalendar.mockResolvedValue(calendarStateFixture());
    const { container } = render(
      <ShellConfigProvider>
        <ProductCustomersScreen scenario="new" />
      </ShellConfigProvider>,
    );
    await screen.findByLabelText("Nome");
    await expectNoA11yViolations(container);
  });

  test("perfil do cliente não acusa violação de axe", async () => {
    customersGet.mockResolvedValue(customerDetailFixture());
    calendarGetCalendar.mockResolvedValue(calendarStateFixture());
    calendarListAppointments.mockResolvedValue([]);
    customersListMemory.mockResolvedValue([]);
    const { container } = render(
      <ShellConfigProvider>
        <ProductCustomersScreen customerId="c1" scenario="detail" />
      </ShellConfigProvider>,
    );
    await screen.findByRole("heading", { name: "Marina Duarte" });
    await expectNoA11yViolations(container);
  });
});

describe("a agenda do perfil sempre pede por customerId, nunca por customerPhone", () => {
  test("a requisição sai por customerId, mesmo com telefone cadastrado", async () => {
    customersGet.mockResolvedValue(
      customerDetailFixture({ id: "c1", phone: "11999990000" }),
    );
    calendarGetCalendar.mockResolvedValue(calendarStateFixture());
    calendarListAppointments.mockResolvedValue([]);
    customersListMemory.mockResolvedValue([]);
    const user = userEvent.setup();
    render(
      <ShellConfigProvider>
        <ProductCustomersScreen customerId="c1" scenario="detail" />
      </ShellConfigProvider>,
    );

    await screen.findByRole("heading", { name: "Marina Duarte" });
    // A agenda do cliente vive na aba "Atendimentos" (Goal075).
    await user.click(screen.getByRole("tab", { name: "Atendimentos" }));
    expect(calendarListAppointments).toHaveBeenCalledTimes(1);
    const [query] = calendarListAppointments.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(query.customerId).toBe("c1");
    expect(query).not.toHaveProperty("customerPhone");
  });

  test("sem telefone no cadastro, a agenda continua sendo pedida por customerId", async () => {
    customersGet.mockResolvedValue(
      customerDetailFixture({ id: "c1", phone: null }),
    );
    calendarGetCalendar.mockResolvedValue(calendarStateFixture());
    calendarListAppointments.mockResolvedValue([]);
    customersListMemory.mockResolvedValue([]);
    const user = userEvent.setup();
    render(
      <ShellConfigProvider>
        <ProductCustomersScreen customerId="c1" scenario="detail" />
      </ShellConfigProvider>,
    );

    await screen.findByRole("heading", { name: "Marina Duarte" });
    await user.click(screen.getByRole("tab", { name: "Atendimentos" }));
    expect(calendarListAppointments).toHaveBeenCalledTimes(1);
    const [query] = calendarListAppointments.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(query.customerId).toBe("c1");
    expect(query).not.toHaveProperty("customerPhone");
    expect(screen.queryByText("Agenda deste cliente indisponível")).toBeNull();
  });
});

describe("itens de lista continuam sendo link e botão para o leitor de tela", () => {
  test("na lista de clientes cada item é um listitem e continua sendo um link", async () => {
    customersList.mockResolvedValue({
      items: [
        customerFixture({ id: "c1", name: "Marina Duarte" }),
        customerFixture({ id: "c2", name: "Bruno Alves" }),
      ],
      managedExternally: false,
      source: "AVENLY",
    });
    render(
      <ShellConfigProvider>
        <ProductCustomersScreen scenario="list" />
      </ShellConfigProvider>,
    );

    const list = await screen.findByRole("list", { name: "Clientes" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    const link = within(list).getByRole("link", { name: /Marina Duarte/ });
    expect(link).toHaveAttribute("href", "/clientes/detalhes?id=c1");
  });

  test("no seletor de responsável cada candidato é um listitem e continua sendo um botão", async () => {
    customersGet.mockResolvedValue(customerDetailFixture({ id: "c1" }));
    calendarGetCalendar.mockResolvedValue(calendarStateFixture());
    calendarListAppointments.mockResolvedValue([]);
    customersListMemory.mockResolvedValue([]);
    customersList.mockResolvedValue({
      items: [customerFixture({ id: "c2", name: "Bruno Alves" })],
      managedExternally: false,
      source: "AVENLY",
    });
    const user = userEvent.setup();
    render(
      <ShellConfigProvider>
        <ProductCustomersScreen customerId="c1" scenario="detail" />
      </ShellConfigProvider>,
    );

    await screen.findByRole("heading", { name: "Marina Duarte" });
    await openGuardianPanel(user);
    await user.click(
      screen.getByRole("button", { name: "Propor responsável" }),
    );

    const list = await screen.findByRole("list", {
      name: "Selecionar responsável",
    });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(
      within(list).getByRole("button", { name: /Bruno Alves/ }),
    ).toBeEnabled();
  });
});
