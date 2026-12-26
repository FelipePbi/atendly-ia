// @vitest-environment jsdom
/**
 * Goal024/WU-04 (Goal012/§Conhecimento): Conhecimento do negócio editável.
 *
 * O que esta suíte prova, com o DTO real de `knowledgeDocumentSchema`:
 *
 * - `KnowledgeSection` lista os documentos, sempre com `BUSINESS_INFO`
 *   excluído — ele é o campo livre de `OtherInfoSection`, não um documento
 *   comum;
 * - o seletor de tipo do formulário de criação nunca oferece
 *   "Outras informações importantes": o contrato reserva esse type a
 *   `PUT /v1/knowledge/other-info` e recusa POST/PUT de documento com esse
 *   type;
 * - criar chama `knowledge.create` com o payload do formulário e insere a
 *   pergunta devolvida na lista, sem recarregar;
 * - editar abre com a resposta gravada (`knowledge.get`) e troca a linha pela
 *   versão nova;
 * - remover chama `knowledge.deactivate` só após confirmação, e a falha
 *   aparece dentro da janela;
 * - `OtherInfoSection` abre com o texto lido de `knowledge.getOtherInfo`, e
 *   salvar vazio apaga;
 * - fechar com texto escrito pergunta antes de descartar;
 * - o erro 502 `KNOWLEDGE_INDEX_UNAVAILABLE` — em criar, editar e no campo
 *   livre — diz que nada foi salvo e mantém o que a pessoa escreveu.
 *
 * Copy e fluxo revistos na revisão de 2026-12-25: a tela falava em
 * "documento", "versão" e "indexar", e editar obrigava a reescrever a resposta.
 */

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { BffHttpError, type KnowledgeDocument, type Service } from "@/data";
import { KnowledgeSection } from "@/features/knowledge/KnowledgeSection";
import { OtherInfoSection } from "@/features/knowledge/OtherInfoSection";

const knowledgeList = vi.fn();
const knowledgeCreate = vi.fn();
const knowledgeEdit = vi.fn();
const knowledgeGet = vi.fn();
const knowledgeDeactivate = vi.fn();
const knowledgeSaveOtherInfo = vi.fn();
const knowledgeGetOtherInfo = vi.fn();
const serviceCatalogList = vi.fn();

vi.mock("@/shared/runtime/ProductRuntime", () => ({
  getProductServices: () => ({
    knowledge: {
      create: knowledgeCreate,
      deactivate: knowledgeDeactivate,
      edit: knowledgeEdit,
      get: knowledgeGet,
      getOtherInfo: knowledgeGetOtherInfo,
      list: knowledgeList,
      saveOtherInfo: knowledgeSaveOtherInfo,
    },
    serviceCatalog: { list: serviceCatalogList },
  }),
}));

function documentFixture(overrides: Partial<KnowledgeDocument> = {}): KnowledgeDocument {
  return {
    checksum: "chk-faq-1",
    createdAt: "2026-09-01T10:00:00.000Z",
    id: "doc-faq",
    serviceId: null,
    source: "MANUAL",
    status: "ACTIVE",
    title: "Horário de funcionamento",
    type: "FAQ",
    updatedAt: "2026-09-01T10:00:00.000Z",
    version: "1",
    ...overrides,
  };
}

function serviceFixture(overrides: Partial<Service> = {}): Service {
  return {
    active: true,
    bufferAfterMinutes: 0,
    bufferBeforeMinutes: 0,
    colorToken: null,
    description: null,
    durationMinutes: 45,
    id: "s1",
    name: "Corte",
    needsReview: false,
    price: 80,
    priceType: "FIXED",
    recurrenceIntervalDays: null,
    reviewOrigin: null,
    ...overrides,
  };
}

function indexUnavailableError(): BffHttpError {
  return new BffHttpError({
    code: "UPSTREAM_ERROR",
    details: { upstreamCode: "KNOWLEDGE_INDEX_UNAVAILABLE" },
    message: "Upstream index is unavailable.",
    requestId: "req-index-1",
    status: 502,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  serviceCatalogList.mockResolvedValue({
    editable: true,
    items: [serviceFixture()],
    source: "AVENLY",
  });
  knowledgeGetOtherInfo.mockResolvedValue({ content: "" });
  knowledgeGet.mockImplementation(async (id: string) => ({
    ...documentFixture({ id }),
    content: "Das 9h às 19h.",
  }));
});

describe("listar", () => {
  test("lista os documentos e exclui BUSINESS_INFO, mesmo se o servidor devolvê-lo", async () => {
    knowledgeList.mockResolvedValue([
      documentFixture({ id: "doc-faq", title: "Horário", type: "FAQ" }),
      documentFixture({
        id: "doc-business-info",
        title: "Outras informações",
        type: "BUSINESS_INFO",
      }),
      documentFixture({
        id: "doc-service",
        serviceId: "s1",
        title: "Cuidados pós-corte",
        type: "CARE",
      }),
    ]);
    render(<KnowledgeSection />);

    expect(await screen.findByText("Horário")).toBeVisible();
    expect(screen.getByText("Cuidados pós-corte")).toBeVisible();
    expect(screen.getByText(/Corte$/)).toBeVisible();
    expect(screen.queryByText("Outras informações")).not.toBeInTheDocument();
  });

  test("pergunta sem serviço mostra 'Todos os serviços'", async () => {
    knowledgeList.mockResolvedValue([documentFixture({ serviceId: null })]);
    render(<KnowledgeSection />);

    expect(await screen.findByText(/Todos os serviços$/)).toBeVisible();
  });

  test("erro ao carregar mostra mensagem recuperável, sem inventar lista", async () => {
    knowledgeList.mockRejectedValue(new Error("falhou"));
    render(<KnowledgeSection />);

    expect(
      await screen.findByText(
        "Não foi possível carregar suas perguntas.",
      ),
    ).toBeVisible();
    expect(screen.queryByText(/Horário/)).not.toBeInTheDocument();
  });
});

describe("o seletor de tipo nunca oferece BUSINESS_INFO", () => {
  test("o formulário de nova pergunta lista os cinco tipos criáveis, sem 'Outras informações importantes'", async () => {
    knowledgeList.mockResolvedValue([]);
    const user = userEvent.setup();
    render(<KnowledgeSection />);

    await screen.findByText(/Nenhuma pergunta ainda/);
    await user.click(screen.getByRole("button", { name: "Nova pergunta" }));

    const typeSelect = screen.getByLabelText("Tipo");
    const optionLabels = within(typeSelect)
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(optionLabels).toEqual([
      "Pergunta frequente",
      "Orientação",
      "Cuidado",
      "Procedimento",
      "Política",
    ]);
    expect(optionLabels).not.toContain("Outras informações importantes");
  });
});

describe("criar", () => {
  test("envia o payload do formulário e insere o documento devolvido na lista", async () => {
    knowledgeList.mockResolvedValue([]);
    const created = documentFixture({
      id: "doc-new",
      serviceId: "s1",
      title: "Política de atraso",
      type: "TEXT_POLICY",
      version: "1",
    });
    knowledgeCreate.mockResolvedValue(created);
    const user = userEvent.setup();
    render(<KnowledgeSection />);

    await screen.findByText(/Nenhuma pergunta ainda/);
    await user.click(screen.getByRole("button", { name: "Nova pergunta" }));
    await user.selectOptions(screen.getByLabelText("Tipo"), "TEXT_POLICY");
    await user.selectOptions(screen.getByLabelText("Vale para"), "s1");
    await user.type(screen.getByLabelText("Pergunta ou assunto"), "Política de atraso");
    await user.type(
      screen.getByLabelText("Resposta"),
      "Tolerância de 10 minutos.",
    );
    await user.click(screen.getByRole("button", { name: "Adicionar" }));

    await waitFor(() =>
      expect(knowledgeCreate).toHaveBeenCalledWith({
        chunks: [{ content: "Tolerância de 10 minutos." }],
        serviceId: "s1",
        title: "Política de atraso",
        type: "TEXT_POLICY",
      }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await screen.findByText("Política de atraso")).toBeVisible();
  });

  test("502 KNOWLEDGE_INDEX_UNAVAILABLE avisa que nada foi salvo e não insere nada na lista", async () => {
    knowledgeList.mockResolvedValue([]);
    knowledgeCreate.mockRejectedValue(indexUnavailableError());
    const user = userEvent.setup();
    render(<KnowledgeSection />);

    await screen.findByText(/Nenhuma pergunta ainda/);
    await user.click(screen.getByRole("button", { name: "Nova pergunta" }));
    await user.type(screen.getByLabelText("Pergunta ou assunto"), "Política nova");
    await user.type(screen.getByLabelText("Resposta"), "Conteúdo qualquer.");
    await user.click(screen.getByRole("button", { name: "Adicionar" }));

    expect(
      await screen.findByText(
        /Nada foi alterado, e o que você escreveu continua aqui/,
      ),
    ).toBeVisible();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText("Política nova")).not.toBeInTheDocument();
  });
});

describe("editar", () => {
  test("abre com a resposta gravada: trocar só a pergunta não obriga a reescrever", async () => {
    const existing = documentFixture({ id: "doc-faq", title: "Horário antigo" });
    knowledgeList.mockResolvedValue([existing]);
    // `replaceVersion` no serviço grava a versão nova com um id gerado
    // (randomUUID), diferente do documento editado: o dublê precisa refletir
    // isso para provar que a tela não duplica a linha.
    knowledgeEdit.mockResolvedValue({
      ...existing,
      id: "doc-faq-v2",
      title: "Horário novo",
      version: "2",
    });
    const user = userEvent.setup();
    const { container } = render(<KnowledgeSection />);

    await screen.findByText("Horário antigo");
    await user.click(screen.getByRole("button", { name: /^Editar/ }));
    await screen.findByRole("dialog", { name: 'Editar "Horário antigo"' });
    await waitFor(() =>
      expect(screen.getByLabelText("Resposta")).toHaveValue("Das 9h às 19h."),
    );

    const titleField = screen.getByLabelText("Pergunta ou assunto");
    await user.clear(titleField);
    await user.type(titleField, "Horário novo");
    // A janela remonta o foco quando `onClose` muda: digitar não pode perdê-lo.
    expect(titleField).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() =>
      expect(knowledgeEdit).toHaveBeenCalledWith("doc-faq", {
        chunks: [{ content: "Das 9h às 19h." }],
        serviceId: null,
        title: "Horário novo",
      }),
    );
    expect(await screen.findByText("Horário novo")).toBeVisible();
    expect(screen.queryByText("Horário antigo")).not.toBeInTheDocument();
    // O id novo não pode sobrar ao lado do antigo: uma linha, não duas.
    expect(container.querySelectorAll(".knowledge-row")).toHaveLength(1);
  });

  test("sem conseguir ler a resposta, não deixa salvar por cima dela", async () => {
    knowledgeList.mockResolvedValue([documentFixture()]);
    knowledgeGet.mockRejectedValueOnce(new Error("falhou"));
    const user = userEvent.setup();
    render(<KnowledgeSection />);

    await user.click(await screen.findByRole("button", { name: /^Editar/ }));
    expect(
      await screen.findByText("Não deu para abrir a resposta salva."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Resposta")).toHaveValue("Das 9h às 19h."),
    );
    expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled();
  });

  test("502 KNOWLEDGE_INDEX_UNAVAILABLE ao editar avisa que nada foi salvo e mantém o texto", async () => {
    knowledgeList.mockResolvedValue([documentFixture({ title: "Horário vigente" })]);
    knowledgeEdit.mockRejectedValue(indexUnavailableError());
    const user = userEvent.setup();
    render(<KnowledgeSection />);

    await user.click(await screen.findByRole("button", { name: /^Editar/ }));
    const answer = screen.getByLabelText("Resposta");
    await waitFor(() => expect(answer).toHaveValue("Das 9h às 19h."));
    await user.type(answer, " Sábado até 15h.");
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    expect(await screen.findByText(/Nada foi alterado/)).toBeVisible();
    expect(answer).toHaveValue("Das 9h às 19h. Sábado até 15h.");
    expect(screen.getByText("Horário vigente")).toBeVisible();
  });
});

describe("validação e saída da janela", () => {
  async function abreNova() {
    const user = userEvent.setup();
    render(<KnowledgeSection />);
    await screen.findByRole("button", { name: /^Editar/ });
    await user.click(screen.getByRole("button", { name: "Nova pergunta" }));
    return user;
  }

  beforeEach(() => {
    knowledgeList.mockResolvedValue([
      documentFixture({ title: "Vocês aceitam cartão?" }),
    ]);
  });

  test("só espaços diz o que falta em cada campo", async () => {
    const user = await abreNova();
    await user.type(screen.getByLabelText("Pergunta ou assunto"), "   ");
    await user.type(screen.getByLabelText("Resposta"), "   ");
    await user.click(screen.getByRole("button", { name: "Adicionar" }));
    expect(screen.getByText("Escreva a pergunta ou o assunto.")).toBeVisible();
    expect(screen.getByText("Escreva a resposta.")).toBeVisible();
    expect(knowledgeCreate).not.toHaveBeenCalled();
  });

  test("pergunta repetida não entra: a IA receberia duas respostas", async () => {
    const user = await abreNova();
    await user.type(
      screen.getByLabelText("Pergunta ou assunto"),
      "voces aceitam cartao",
    );
    await user.type(screen.getByLabelText("Resposta"), "Só pix.");
    await user.click(screen.getByRole("button", { name: "Adicionar" }));
    expect(screen.getByText(/Você já tem essa pergunta/)).toBeVisible();
    expect(knowledgeCreate).not.toHaveBeenCalled();

    // Para um serviço só, a mesma pergunta é outra resposta.
    knowledgeCreate.mockResolvedValue(documentFixture({ id: "doc-2" }));
    await user.selectOptions(screen.getByLabelText("Vale para"), "s1");
    await user.click(screen.getByRole("button", { name: "Adicionar" }));
    await waitFor(() => expect(knowledgeCreate).toHaveBeenCalledTimes(1));
  });

  test("resposta acima do limite diz o tamanho em vez de cortar", async () => {
    const user = await abreNova();
    await user.type(screen.getByLabelText("Pergunta ou assunto"), "Atraso");
    await user.click(screen.getByLabelText("Resposta"));
    await user.paste("a".repeat(6001));
    await user.click(screen.getByRole("button", { name: "Adicionar" }));
    expect(screen.getByText(/tem 6\.001 letras e o limite é 6\.000/)).toBeVisible();
    expect(knowledgeCreate).not.toHaveBeenCalled();
  });

  test("Esc com texto escrito pergunta antes de descartar", async () => {
    const user = await abreNova();
    await user.type(screen.getByLabelText("Resposta"), "Sim, com hora marcada.");
    await user.keyboard("{Escape}");
    await screen.findByRole("dialog", { name: "Descartar o que você escreveu?" });
    await user.click(screen.getByRole("button", { name: "Continuar editando" }));
    expect(screen.getByLabelText("Resposta")).toHaveValue("Sim, com hora marcada.");

    await user.keyboard("{Escape}");
    await user.click(await screen.findByRole("button", { name: "Descartar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("sem nada escrito, fecha direto", async () => {
    const user = await abreNova();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("o erro de uma tentativa não reaparece na próxima", async () => {
    knowledgeCreate.mockRejectedValue(indexUnavailableError());
    const user = await abreNova();
    await user.type(screen.getByLabelText("Pergunta ou assunto"), "Atraso");
    await user.type(screen.getByLabelText("Resposta"), "10 minutos.");
    await user.click(screen.getByRole("button", { name: "Adicionar" }));
    await screen.findByText(/Nada foi alterado/);
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await user.click(await screen.findByRole("button", { name: "Descartar" }));
    await user.click(screen.getByRole("button", { name: "Nova pergunta" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("remover", () => {
  test("só remove após confirmação", async () => {
    const existing = documentFixture({ id: "doc-faq", title: "Horário" });
    knowledgeList.mockResolvedValue([existing]);
    knowledgeDeactivate.mockResolvedValue({ ...existing, status: "INACTIVE" });
    const user = userEvent.setup();
    render(<KnowledgeSection />);

    await user.click(await screen.findByRole("button", { name: 'Remover "Horário"' }));
    const dialog = await screen.findByRole("dialog", {
      name: "Remover esta pergunta?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Manter" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(knowledgeDeactivate).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: 'Remover "Horário"' }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Remover" }),
    );
    await waitFor(() => expect(knowledgeDeactivate).toHaveBeenCalledWith("doc-faq"));
    expect(screen.queryByText("Horário")).not.toBeInTheDocument();
  });

  test("a falha aparece dentro da janela, não atrás dela", async () => {
    knowledgeList.mockResolvedValue([documentFixture({ title: "Horário" })]);
    knowledgeDeactivate.mockRejectedValue(indexUnavailableError());
    const user = userEvent.setup();
    render(<KnowledgeSection />);

    await user.click(await screen.findByRole("button", { name: 'Remover "Horário"' }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Remover" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Não deu para remover",
    );
    expect(screen.getByText("Horário")).toBeInTheDocument();
  });
});

describe("campo livre (Outras informações importantes)", () => {
  test("nasce vazio quando nunca foi salvo, e confirma o salvo", async () => {
    knowledgeSaveOtherInfo.mockResolvedValue(
      documentFixture({ id: "doc-other-info", type: "BUSINESS_INFO" }),
    );
    const user = userEvent.setup();
    render(<OtherInfoSection />);

    const contentField = await screen.findByLabelText("Conteúdo");
    expect(contentField).toHaveValue("");
    await user.type(contentField, "Aceitamos cartão e pix.");
    await user.click(screen.getByRole("button", { name: "Salvar informações" }));

    await waitFor(() =>
      expect(knowledgeSaveOtherInfo).toHaveBeenCalledWith(
        "Aceitamos cartão e pix.",
      ),
    );
    expect(await screen.findByText("Informações salvas.")).toBeVisible();
    expect(screen.queryByText(/versão/)).not.toBeInTheDocument();
  });

  test("apagar o texto e salvar apaga de verdade", async () => {
    knowledgeGetOtherInfo.mockResolvedValue({ content: "Promoção até 24/12." });
    knowledgeSaveOtherInfo.mockResolvedValue(null);
    const user = userEvent.setup();
    render(<OtherInfoSection />);

    const contentField = await screen.findByDisplayValue("Promoção até 24/12.");
    await user.clear(contentField);
    await user.click(screen.getByRole("button", { name: "Salvar informações" }));

    await waitFor(() => expect(knowledgeSaveOtherInfo).toHaveBeenCalledWith(""));
    expect(await screen.findByText(/Texto apagado/)).toBeVisible();
  });

  test("falha de leitura oferece tentar de novo na própria seção", async () => {
    knowledgeGetOtherInfo.mockRejectedValueOnce(new Error("falhou"));
    knowledgeGetOtherInfo.mockResolvedValueOnce({ content: "Aceito pix." });
    const user = userEvent.setup();
    render(<OtherInfoSection />);

    await user.click(
      await screen.findByRole("button", { name: "Tentar novamente" }),
    );
    expect(await screen.findByDisplayValue("Aceito pix.")).toBeEnabled();
  });

  test("502 KNOWLEDGE_INDEX_UNAVAILABLE no campo livre avisa que nada foi salvo", async () => {
    knowledgeSaveOtherInfo.mockRejectedValue(indexUnavailableError());
    const user = userEvent.setup();
    render(<OtherInfoSection />);

    await user.type(screen.getByLabelText("Conteúdo"), "Texto qualquer.");
    await user.click(screen.getByRole("button", { name: "Salvar informações" }));

    expect(
      await screen.findByText(
        /Nada foi alterado/,
      ),
    ).toBeVisible();
    expect(screen.getByLabelText("Conteúdo")).toHaveValue("Texto qualquer.");
  });
});
