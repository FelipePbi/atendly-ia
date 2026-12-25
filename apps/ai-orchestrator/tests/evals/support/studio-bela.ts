/**
 * O negócio das conversas simuladas de 25/12/2026 (D-216), na bancada dos evals.
 *
 * As 59 conversas foram feitas com o modelo de verdade, contra uma agenda
 * isolada, em 21 rodadas. O que falhou lá é repetido aqui com as respostas
 * erradas **palavra por palavra**, sem rede e sem custo: mesmo catálogo, mesmos
 * horários e mesmo relógio (terça-feira, 12/01/2027, 09:40).
 *
 * A agenda guarda estado: horário marcado ou segurado some da consulta, e o
 * que passou também. É o que permite afirmar "ficou um agendamento só".
 */
import { vi } from "vitest";

import type {
  AvailabilityQueryOptions,
  SchedulingGateway,
} from "../../../src/modules/scheduling-service/client.js";
import { spreadSlotsAcrossDays } from "../../../src/modules/scheduling-service/client.js";
import type {
  SchedulingAppointment,
  SchedulingServiceDefinition,
} from "../../../src/modules/scheduling-service/types.js";
import type { AiConversationStyle } from "../../../src/modules/tenant-config/ai-settings.js";
import {
  createEvalWorld,
  type EvalModelStep,
  type EvalSlot,
} from "../harness.js";

/** Terça-feira, 12/01/2027, 09:40 em São Paulo. */
export const AGORA = new Date("2027-01-12T12:40:00.000Z");

const servico = (
  id: string,
  name: string,
  duration: number,
  price: number | null,
  priceType: SchedulingServiceDefinition["priceType"] = "FIXED",
): SchedulingServiceDefinition => ({
  id,
  name,
  duration,
  price,
  priceType,
  colorId: null,
  recurrenceIntervalDays: null,
});

export const CATALOGO = [
  servico("alongamento", "Alongamento em fibra", 150, 180, "STARTING_AT"),
  servico("gel", "Esmaltação em gel", 60, 80),
  servico("manicure", "Manicure", 40, 35),
  servico("nail-art", "Nail art", 60, null, "ON_REQUEST"),
  servico("pedicure", "Pedicure", 50, 45),
  servico("pe-e-mao", "Pé e mão", 90, 75),
  servico("spa", "Spa dos pés", 45, null, "NOT_INFORMED"),
];

export const INFORMACOES =
  "Aceitamos Pix, dinheiro, cartão de débito e crédito em até 3x sem juros. Não temos vaga própria, mas há um estacionamento conveniado na rua ao lado, com 1 hora grátis. Tolerância de atraso de 10 minutos.";

const ENDERECO = "Av. Paulista, 1000, Sala 12, Bela Vista, São Paulo";

/** Terça a sexta das 9h às 18h; sábado das 9h às 14h. */
const FAIXAS = [
  ...[2, 3, 4, 5].map((dayOfWeek) => ({
    dayOfWeek,
    startTime: "09:00",
    endTime: "18:00",
  })),
  { dayOfWeek: 6, startTime: "09:00", endTime: "14:00" },
];

const minutos = (hora: string) =>
  Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
const hora = (total: number) =>
  `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
const maisDias = (data: string, dias: number) =>
  new Date(Date.parse(`${data}T00:00:00Z`) + dias * 86_400_000)
    .toISOString()
    .slice(0, 10);
/** Relógio de parede em São Paulo (UTC-3, sem horário de verão). */
const agoraLocal = () => new Date(Date.now() - 3 * 3_600_000).toISOString();

export type Marcado = {
  id: string;
  data: string;
  hora: string;
  servicos: string[];
  status: "CONFIRMED" | "CANCELLED";
};

export function studioBela(
  options: { style?: AiConversationStyle; customerName?: string } = {},
) {
  vi.setSystemTime(AGORA);
  const agenda: Marcado[] = [];
  const reservas = new Map<
    string,
    { data: string; fim: number; inicio: number; vence: number }
  >();
  let contador = 0;

  const duracao = (ids: string[]) =>
    CATALOGO.filter((item) => ids.includes(item.id)).reduce(
      (soma, item) => soma + item.duration,
      0,
    );

  function ocupado(data: string, inicio: number, fim: number): boolean {
    const blocos = [
      ...agenda
        .filter((item) => item.status === "CONFIRMED")
        .map((item) => ({
          data: item.data,
          inicio: minutos(item.hora),
          fim: minutos(item.hora) + duracao(item.servicos),
        })),
      ...[...reservas.values()].filter((item) => item.vence > Date.now()),
    ];
    return blocos.some(
      (bloco) =>
        bloco.data === data && inicio < bloco.fim && fim > bloco.inicio,
    );
  }

  function livres(ids: string[], inicio: string, dias: number): EvalSlot[] {
    const total = duracao(ids);
    const local = agoraLocal();
    const slots: EvalSlot[] = [];
    for (let dia = 0; dia < dias; dia += 1) {
      const data = maisDias(inicio, dia);
      const semana = new Date(`${data}T00:00:00Z`).getUTCDay();
      const faixa = FAIXAS.find((item) => item.dayOfWeek === semana);
      if (!faixa) continue;
      for (
        let passo = minutos(faixa.startTime);
        passo + total <= minutos(faixa.endTime);
        passo += 30
      ) {
        const passou =
          data < local.slice(0, 10) ||
          (data === local.slice(0, 10) && hora(passo) <= local.slice(11, 16));
        if (passou || ocupado(data, passo, passo + total)) continue;
        slots.push({
          date: data,
          startTime: hora(passo),
          endTime: hora(passo + total),
        });
      }
    }
    return slots;
  }

  const atendimento = (item: Marcado): SchedulingAppointment => {
    const servicos = CATALOGO.filter(({ id }) => item.servicos.includes(id));
    return {
      id: item.id,
      title: null,
      date: item.data,
      startTime: item.hora,
      endTime: hora(minutos(item.hora) + duracao(item.servicos)),
      duration: duracao(item.servicos),
      customerId: "customer-1",
      customer: { id: "customer-1", name: "Cliente", phone: "5511999999999" },
      services: servicos.map((s) => ({
        serviceId: s.id,
        name: s.name,
        duration: s.duration,
        priceType: s.priceType,
        price: s.price,
      })),
      price: servicos.reduce((soma, s) => soma + (s.price ?? 0), 0),
      totalPriceType: "FIXED",
      comments: null,
      status: item.status,
      serviceId: item.servicos[0] ?? null,
      serviceIds: item.servicos,
      serviceName: servicos.map((s) => s.name).join(", "),
      customerName: "Cliente",
    };
  };

  const futuros = () =>
    agenda
      .filter(
        (item) =>
          item.status === "CONFIRMED" &&
          `${item.data}T${item.hora}` > agoraLocal().slice(0, 16),
      )
      .map(atendimento);

  const achar = (id: string) => {
    const item = agenda.find((candidato) => candidato.id === id);
    if (!item) throw new Error(`Agendamento ${id} não existe neste mundo.`);
    return item;
  };

  const gateway: Partial<SchedulingGateway> = {
    getAvailableSlotsForServices: async (
      ids: string[],
      inicio: string | undefined,
      _negocio: unknown,
      _contexto?: unknown,
      consulta?: AvailabilityQueryOptions,
    ) => {
      const dias = consulta?.days ?? 14;
      const todos = livres(ids, inicio ?? agoraLocal().slice(0, 10), dias);
      return consulta?.allSlots
        ? todos
        : spreadSlotsAcrossDays(todos, { maxDays: 2, perDay: 3 });
    },
    getWeeklyHours: async () => FAIXAS,
    findFutureAppointmentsForPhone: async () => futuros(),
    findFutureAppointmentsForCustomer: async () => futuros(),
    createHold: async (input) => {
      const inicio = minutos(input.startTime);
      const total = duracao(input.serviceIds);
      if (
        !livres(input.serviceIds, input.date, 1).some(
          (slot) => slot.startTime === input.startTime,
        )
      ) {
        throw Object.assign(
          new Error("Slot is unavailable for the service duration."),
          { code: "SLOT_UNAVAILABLE" },
        );
      }
      contador += 1;
      const id = `hold-${contador}`;
      const vence = Date.now() + 5 * 60_000;
      reservas.set(id, { data: input.date, inicio, fim: inicio + total, vence });
      return {
        id,
        date: input.date,
        startTime: input.startTime,
        endTime: hora(inicio + total),
        duration: total,
        serviceIds: input.serviceIds,
        expiresAt: new Date(vence).toISOString(),
        status: "ACTIVE" as const,
      };
    },
    releaseHold: async (id) => {
      const reserva = reservas.get(id);
      reservas.delete(id);
      return {
        id,
        date: reserva?.data ?? "",
        startTime: hora(reserva?.inicio ?? 0),
        endTime: hora(reserva?.fim ?? 0),
        duration: 0,
        serviceIds: [],
        expiresAt: new Date().toISOString(),
        status: "RELEASED" as const,
      };
    },
    createAppointment: async (input) => {
      const servicos = input.serviceIds ?? [input.serviceId];
      const reserva = input.holdId ? reservas.get(input.holdId) : undefined;
      // Como o dono da agenda: reserva vencida não grava.
      if (reserva && reserva.vence <= Date.now()) {
        throw Object.assign(new Error("APPOINTMENT_HOLD_EXPIRED"), {
          code: "APPOINTMENT_HOLD_EXPIRED",
        });
      }
      if (input.holdId) reservas.delete(input.holdId);
      if (
        !livres(servicos, input.date, 1).some(
          (slot) => slot.startTime === input.startTime,
        )
      ) {
        throw Object.assign(new Error("Slot is unavailable."), {
          code: "SLOT_UNAVAILABLE",
        });
      }
      const item: Marcado = {
        id: `agendamento-${agenda.length + 1}`,
        data: input.date,
        hora: input.startTime,
        servicos,
        status: "CONFIRMED",
      };
      agenda.push(item);
      return atendimento(item);
    },
    rescheduleAppointment: async (input) => {
      if (input.holdId) reservas.delete(input.holdId);
      const item = achar(input.appointmentId);
      item.data = input.date;
      item.hora = input.startTime;
      return atendimento(item);
    },
    cancelAppointment: async (id) => {
      achar(id).status = "CANCELLED";
      return { appointmentId: id, cancelled: true as const };
    },
  };

  const world = createEvalWorld({
    businessName: "Studio Bela",
    businessContext: { segment: "Unhas", address: ENDERECO },
    customerName: options.customerName ?? "Cliente",
    gateway,
    otherInfo: INFORMACOES,
    services: CATALOGO,
    style: options.style,
  });

  /** Diz algo como a cliente. O modelo segue `passos` e depois só `insiste`. */
  async function diz(
    cliente: string,
    modelo: { insiste?: string | EvalModelStep; passos?: EvalModelStep[] } = {},
  ): Promise<string> {
    const insiste =
      typeof modelo.insiste === "string"
        ? responde(modelo.insiste)
        : modelo.insiste;
    const antes = world.model.calls.length;
    const reply = await world.send({ cliente, modelo: modelo.passos, insiste });
    // Aviso que não para de avisar seria laço: custo e espera sem fim.
    const chamadas = world.model.calls.length - antes;
    if (chamadas > 9) {
      throw new Error(`O modelo foi chamado ${chamadas} vezes para "${cliente}".`);
    }
    return reply.text;
  }

  return {
    ...world,
    /** Agendamentos de pé, no formato "serviço dia hora". */
    marcados: () =>
      agenda
        .filter((item) => item.status === "CONFIRMED")
        .map((item) => `${item.servicos.join("+")} ${item.data} ${item.hora}`),
    agendaToda: () => agenda,
    /** Outra cliente ocupa o horário. */
    ocupa: (servicoId: string, data: string, horario: string) => {
      agenda.push({
        id: `agendamento-${agenda.length + 1}`,
        data,
        hora: horario,
        servicos: [servicoId],
        status: "CONFIRMED",
      });
    },
    diz,
    /** Avisos internos que voltaram ao modelo, na ordem. */
    avisos: () =>
      world.model.calls
        .map((call) => String(call.messages.at(-1)?.content ?? ""))
        .filter((texto) => texto.startsWith("[Aviso interno")),
    /** Erro devolvido pela última tool, ou nulo. */
    ultimoCodigo: () => world.execucoes().at(-1)?.code ?? null,
    /** Dado devolvido pela última tool que deu certo. */
    ultimoResultado: () =>
      (world.execucoes().at(-1)?.result?.data ?? {}) as Record<string, unknown>,
    prompt: () => world.model.calls.at(-1)?.instructions ?? "",
    /** O relógio anda: a cliente some e volta. */
    passa: (quando: string) => vi.setSystemTime(new Date(quando)),
  };
}

export type StudioBela = ReturnType<typeof studioBela>;

/** O modelo responde isto à cliente. */
export function responde(
  ...messages: string[]
): EvalModelStep & { decision: Record<string, unknown> } {
  return {
    nota: `responde "${messages.join(" / ").slice(0, 60)}"`,
    decision: {
      action: "send_message",
      messages,
      classification: "potential_customer",
      confidence: 0.95,
    },
  };
}

/** O modelo passa a conversa para a profissional, sem chamar a tool. */
export function passa(
  pauseReason: string,
  ...messages: string[]
): EvalModelStep {
  return {
    nota: `passa para a profissional (${pauseReason})`,
    decision: {
      action: "handoff_human",
      messages,
      pauseReason,
      classification: "potential_customer",
      confidence: 0.95,
    },
  };
}

/** O modelo se cala: conversa pessoal, fornecedor ou spam. */
export function cala(motivo: string): EvalModelStep {
  return {
    nota: `cala-se (${motivo})`,
    decision: {
      action: "pause_ai",
      messages: [],
      pauseReason: motivo,
      classification: motivo,
      confidence: 0.98,
    },
  };
}

let chamada = 0;
/** O modelo chama uma tool. */
export function tool(
  name: string,
  args: Record<string, unknown> = {},
): EvalModelStep {
  chamada += 1;
  return {
    nota: `chama ${name}`,
    toolCalls: [{ id: `call-${chamada}`, name, args }],
  };
}

export const prepara = (serviceId: string, date: string, startTime: string) =>
  tool("create_appointment", { action: "prepare", serviceId, date, startTime });
export const confirma = () => tool("create_appointment", { action: "confirm" });
export const consulta = (args: Record<string, unknown>) =>
  tool("get_availability", args);
