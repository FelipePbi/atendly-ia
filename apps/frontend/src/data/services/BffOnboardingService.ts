import { type BffHttpClient, routeSchema } from "../http/BffHttpClient";
import type {
  AiTone,
  BusinessAddressParts,
  BusinessModality,
  CalendarSource,
  OnboardingState,
  PostalCodeLookup,
} from "../mappers/publicApiSchemas";

export interface OnboardingPatch {
  ai?: { tone: AiTone };
  availability?: {
    rules: Array<{
      active?: boolean;
      dayOfWeek: number;
      endTime: string;
      startTime: string;
    }>;
    timezone: string;
  };
  business?: {
    category: string;
    name: string;
    timezone: string;
    /** Ausente preserva o que já está gravado (Goal018/WU-01). */
    modalities?: BusinessModality[];
    /** Chave ausente preserva o valor gravado; `null` apaga. */
    address?: string | null;
    /** Partes do endereço; o BFF monta `address` a partir delas. */
    addressParts?: BusinessAddressParts | null;
  };
  calendar?: {
    source: CalendarSource;
    timezone: string;
  };
  service?: {
    active?: boolean;
    durationMinutes: number;
    id?: string;
    name: string;
    price?: number | null;
    priceType: "FIXED" | "STARTING_AT" | "ON_REQUEST" | "NOT_INFORMED";
  };
}

export class BffOnboardingService {
  constructor(private readonly http: BffHttpClient) {}

  get(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/onboarding",
      schema: routeSchema<OnboardingState>("GET", "/v1/onboarding"),
      signal,
    });
  }

  /** Endereço de um CEP (D-215); `address` nulo quando não achou. */
  addressByPostalCode(postalCode: string, signal?: AbortSignal) {
    return this.http.request({
      path: `/v1/address/postal-code/${encodeURIComponent(postalCode)}`,
      schema: routeSchema<PostalCodeLookup>(
        "GET",
        "/v1/address/postal-code/:postalCode",
      ),
      signal,
    });
  }

  update(input: OnboardingPatch, signal?: AbortSignal) {
    return this.http.request({
      body: input,
      method: "PATCH",
      path: "/v1/onboarding",
      schema: routeSchema<OnboardingState>("PATCH", "/v1/onboarding"),
      signal,
    });
  }

  complete(signal?: AbortSignal) {
    return this.http.request({
      method: "POST",
      path: "/v1/onboarding/complete",
      schema: routeSchema<OnboardingState>("POST", "/v1/onboarding/complete"),
      signal,
    });
  }
}
