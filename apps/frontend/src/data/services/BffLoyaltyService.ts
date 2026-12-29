import { type BffHttpClient, routeSchema } from "../http/BffHttpClient";
import type {
  AppointmentLoyalty,
  CustomerArea,
  CustomerLoyalty,
  LoyaltyAdjustmentInput,
  LoyaltyOverview,
  LoyaltyProgram,
  LoyaltyProgramInput,
  LoyaltyProgramState,
  LoyaltyReward,
  LoyaltyUseRewardInput,
} from "../mappers/publicApiSchemas";

/** Fidelidade (D-247): cartão, selos e prêmios. */
export class BffLoyaltyService {
  constructor(private readonly http: BffHttpClient) {}

  /** Se esta conta enxerga a Fidelidade. */
  access(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/loyalty/access",
      schema: routeSchema<{ enabled: boolean }>("GET", "/v1/loyalty/access"),
      signal,
    });
  }

  program(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/loyalty/program",
      schema: routeSchema<LoyaltyProgramState>("GET", "/v1/loyalty/program"),
      signal,
    });
  }

  saveProgram(input: LoyaltyProgramInput) {
    return this.http.request({
      body: input,
      method: "PUT",
      path: "/v1/loyalty/program",
      schema: routeSchema<LoyaltyProgram>("PUT", "/v1/loyalty/program"),
    });
  }

  /** Nenhum cartão novo nasce; os abertos seguem. */
  turnOff() {
    return this.http.request({
      method: "DELETE",
      path: "/v1/loyalty/program",
      schema: routeSchema<{ openCards: number }>(
        "DELETE",
        "/v1/loyalty/program",
      ),
    });
  }

  overview(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/loyalty/overview",
      schema: routeSchema<LoyaltyOverview>("GET", "/v1/loyalty/overview"),
      signal,
    });
  }

  customer(id: string, signal?: AbortSignal) {
    return this.http.request({
      path: `/v1/loyalty/customers/${encodeURIComponent(id)}`,
      schema: routeSchema<CustomerLoyalty>("GET", "/v1/loyalty/customers/:id"),
      signal,
    });
  }

  adjust(id: string, input: LoyaltyAdjustmentInput) {
    return this.http.request({
      body: input,
      method: "POST",
      path: `/v1/loyalty/customers/${encodeURIComponent(id)}/adjustments`,
      schema: routeSchema<CustomerLoyalty>(
        "POST",
        "/v1/loyalty/customers/:id/adjustments",
      ),
    });
  }

  setParticipation(id: string, participates: boolean) {
    return this.http.request({
      body: { participates },
      method: "PUT",
      path: `/v1/loyalty/customers/${encodeURIComponent(id)}/participation`,
      schema: routeSchema<CustomerLoyalty>(
        "PUT",
        "/v1/loyalty/customers/:id/participation",
      ),
    });
  }

  /** Link pessoal da área da cliente; `rotate` faz o anterior parar. */
  areaLink(id: string, rotate = false) {
    return this.http.request({
      body: { rotate },
      method: "POST",
      path: `/v1/loyalty/customers/${encodeURIComponent(id)}/area-link`,
      schema: routeSchema<{ url: string }>(
        "POST",
        "/v1/loyalty/customers/:id/area-link",
      ),
    });
  }

  /** A página pública da cliente, aberta pelo código do link. */
  customerArea(token: string, signal?: AbortSignal) {
    return this.http.request({
      body: { token },
      method: "POST",
      path: "/v1/customer-area",
      schema: routeSchema<CustomerArea>("POST", "/v1/customer-area"),
      signal,
    });
  }

  useReward(id: string, input: LoyaltyUseRewardInput) {
    return this.http.request({
      body: input,
      method: "POST",
      path: `/v1/loyalty/rewards/${encodeURIComponent(id)}/use`,
      schema: routeSchema<LoyaltyReward>("POST", "/v1/loyalty/rewards/:id/use"),
    });
  }

  undoReward(id: string) {
    return this.http.request({
      method: "POST",
      path: `/v1/loyalty/rewards/${encodeURIComponent(id)}/undo`,
      schema: routeSchema<LoyaltyReward>(
        "POST",
        "/v1/loyalty/rewards/:id/undo",
      ),
    });
  }

  /** Etiquetas de até 100 atendimentos. */
  appointments(ids: readonly string[], signal?: AbortSignal) {
    return this.http.request({
      path: `/v1/loyalty/appointments?ids=${ids.map(encodeURIComponent).join(",")}`,
      schema: routeSchema<AppointmentLoyalty[]>(
        "GET",
        "/v1/loyalty/appointments",
      ),
      signal,
    });
  }
}
