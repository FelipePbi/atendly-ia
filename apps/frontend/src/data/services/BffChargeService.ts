import { type BffHttpClient, routeSchema } from "../http/BffHttpClient";
import type {
  Charge,
  ChargeList,
  ChargeMessageResult,
} from "../mappers/publicApiSchemas";

export interface CreateChargeInput {
  /** Um dos dois: a dívida de um atendimento, ou a de uma cliente. */
  appointmentId?: string;
  customerId?: string;
  amount: number;
  dueDate?: string | null;
  note?: string | null;
}

/** Quem ficou devendo (D-244). */
export class BffChargeService {
  constructor(private readonly http: BffHttpClient) {}

  list(
    query: {
      appointmentId?: string;
      customerId?: string;
      status?: "open" | "paid";
    },
    signal?: AbortSignal,
  ) {
    const params = new URLSearchParams(
      Object.entries(query).filter(([, value]) => Boolean(value)),
    ).toString();
    return this.http.request({
      path: `/v1/charges${params ? `?${params}` : ""}`,
      schema: routeSchema<ChargeList>("GET", "/v1/charges"),
      signal,
    });
  }

  create(input: CreateChargeInput) {
    return this.http.request({
      body: input,
      method: "POST",
      path: "/v1/charges",
      schema: routeSchema<Charge>("POST", "/v1/charges"),
    });
  }

  update(
    id: string,
    input: { amount?: number; dueDate?: string | null; note?: string | null },
  ) {
    return this.http.request({
      body: input,
      method: "PATCH",
      path: `/v1/charges/${encodeURIComponent(id)}`,
      schema: routeSchema<Charge>("PATCH", "/v1/charges/:id"),
    });
  }

  pay(id: string, amount: number) {
    return this.http.request({
      body: { amount },
      method: "POST",
      path: `/v1/charges/${encodeURIComponent(id)}/payments`,
      schema: routeSchema<Charge>("POST", "/v1/charges/:id/payments"),
    });
  }

  cancel(id: string) {
    return this.http.request({
      method: "POST",
      path: `/v1/charges/${encodeURIComponent(id)}/cancel`,
      schema: routeSchema<Charge>("POST", "/v1/charges/:id/cancel"),
    });
  }

  /** Manda o texto para a cliente pelo WhatsApp do negócio. */
  message(id: string, text: string) {
    return this.http.request({
      body: { text },
      method: "POST",
      path: `/v1/charges/${encodeURIComponent(id)}/message`,
      schema: routeSchema<ChargeMessageResult>(
        "POST",
        "/v1/charges/:id/message",
      ),
    });
  }
}
