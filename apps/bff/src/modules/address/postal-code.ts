import { z } from "zod";

import { env } from "../../config/env.js";

/**
 * Endereço de um CEP. Só o CEP sai daqui: nem negócio, nem pessoa, nem sessão
 * vão na consulta. Dois serviços públicos, o segundo quando o primeiro falha;
 * sem nenhum, a pessoa digita o endereço como sempre.
 */
export interface PostalCodeAddress {
  city: string;
  district: string;
  state: string;
  street: string;
}

export type PostalCodeLookup =
  | { status: "FOUND"; address: PostalCodeAddress }
  | { status: "NOT_FOUND" }
  | { status: "UNAVAILABLE" };

const TIMEOUT_MS = 2_500;

const viaCepSchema = z.object({
  bairro: z.string().optional(),
  erro: z.union([z.boolean(), z.string()]).optional(),
  localidade: z.string().optional(),
  logradouro: z.string().optional(),
  uf: z.string().optional(),
});

const brasilApiSchema = z.object({
  city: z.string().nullish(),
  neighborhood: z.string().nullish(),
  state: z.string().nullish(),
  street: z.string().nullish(),
});

/** O destino é fixado na configuração; só o caminho leva o CEP. */
function requestOptions(): RequestInit {
  return {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  };
}

async function jsonBody(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function found(address: PostalCodeAddress): PostalCodeLookup {
  // CEP geral de cidade pequena vem sem rua nem bairro: ainda serve.
  return address.city && address.state
    ? { address, status: "FOUND" }
    : { status: "NOT_FOUND" };
}

async function fromViaCep(postalCode: string): Promise<PostalCodeLookup> {
  const response = await fetch(
    `${env.VIACEP_BASE_URL}/ws/${postalCode}/json/`,
    requestOptions(),
  );
  const parsed = viaCepSchema.safeParse(await jsonBody(response));
  if (response.status !== 200 || !parsed.success) {
    return { status: "UNAVAILABLE" };
  }
  if (parsed.data.erro) return { status: "NOT_FOUND" };
  return found({
    city: parsed.data.localidade ?? "",
    district: parsed.data.bairro ?? "",
    state: parsed.data.uf ?? "",
    street: parsed.data.logradouro ?? "",
  });
}

async function fromBrasilApi(postalCode: string): Promise<PostalCodeLookup> {
  const response = await fetch(
    `${env.BRASIL_API_BASE_URL}/api/cep/v1/${postalCode}`,
    requestOptions(),
  );
  if (response.status === 404) return { status: "NOT_FOUND" };
  const parsed = brasilApiSchema.safeParse(await jsonBody(response));
  if (response.status !== 200 || !parsed.success) {
    return { status: "UNAVAILABLE" };
  }
  return found({
    city: parsed.data.city ?? "",
    district: parsed.data.neighborhood ?? "",
    state: parsed.data.state ?? "",
    street: parsed.data.street ?? "",
  });
}

export async function lookupPostalCode(
  postalCode: string,
): Promise<PostalCodeLookup> {
  for (const source of [fromViaCep, fromBrasilApi]) {
    try {
      const result = await source(postalCode);
      if (result.status !== "UNAVAILABLE") return result;
    } catch {
      // Fora do ar ou lento: tenta o próximo.
    }
  }
  return { status: "UNAVAILABLE" };
}
