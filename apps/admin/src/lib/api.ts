import {
  type AdminAiCheck,
  adminApiRoutes,
  type AdminBalance,
  type AdminFeatureChangeResult,
  type AdminPlatformWhatsapp,
  type AdminSession,
  type AdminSupportPassword,
  type FeatureKey,
} from "@avenly-ia/public-api-contract";
import type { z } from "zod";

const BASE_URL = (
  process.env.NEXT_PUBLIC_BFF_URL?.trim() || "/api/bff"
).replace(/\/$/u, "");
const CSRF_HEADER = "x-csrf-token";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Query = Record<string, string | number | undefined>;

/** Vigente da sessão; chega em toda resposta autenticada e vai nas mutações. */
let csrfToken = "";

async function call(
  method: "GET" | "POST",
  pattern: string,
  options: {
    params?: { id: string };
    query?: Query;
    body?: unknown;
    signal?: AbortSignal;
  } = {},
): Promise<unknown> {
  const route = adminApiRoutes.find(
    (item) => item.method === method && item.pathPattern === pattern,
  );
  if (!route) throw new Error(`Unknown admin route: ${method} ${pattern}`);

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const path = pattern.replace(
    ":id",
    encodeURIComponent(options.params?.id ?? ""),
  );
  let response: Response;
  try {
    response = await fetch(
      `${BASE_URL}${path}${search.size ? `?${search.toString()}` : ""}`,
      {
        method,
        credentials: "include",
        cache: "no-store",
        signal: options.signal,
        headers: {
          accept: "application/json",
          ...(method === "POST" ? { "content-type": "application/json" } : {}),
          ...(method === "POST" && csrfToken
            ? { [CSRF_HEADER]: csrfToken }
            : {}),
        },
        body:
          method === "POST" ? JSON.stringify(options.body ?? {}) : undefined,
      },
    );
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Sem conexão com a Avenly. Confira sua internet.",
    );
  }
  csrfToken = response.headers.get(CSRF_HEADER) ?? csrfToken;
  const payload = (await response.json().catch(() => null)) as {
    data?: unknown;
    error?: { code?: string };
  } | null;
  if (!response.ok) {
    const code = payload?.error?.code ?? "HTTP_ERROR";
    throw new ApiError(
      response.status,
      code,
      messageFor(response.status, code),
    );
  }
  const parsed = (route.schema as z.ZodType).safeParse(payload?.data);
  if (!parsed.success) {
    throw new ApiError(
      response.status,
      "INVALID_RESPONSE",
      "A resposta do servidor veio em um formato inesperado.",
    );
  }
  return parsed.data;
}

function messageFor(status: number, code: string): string {
  if (code === "ACCESS_LINK_INVALID") {
    return "Este link venceu ou já foi usado. Peça outro.";
  }
  if (code === "CONFIGURATION_ERROR") {
    return "O envio de e-mail não está configurado neste ambiente.";
  }
  if (code === "ACCOUNT_SUSPENDED") {
    return "Este usuário está inativo. Reative antes de entrar.";
  }
  if (status === 401) return "Sua sessão terminou. Entre de novo.";
  if (status === 404) return "Não encontramos isto. Pode ter sido apagado.";
  if (status === 429) {
    return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
  }
  if (status >= 500) {
    return "Um serviço não respondeu e nada mudou. Tente de novo em instantes.";
  }
  return "Não foi possível concluir. Confira os dados e tente de novo.";
}

export function read<T>(
  pattern: string,
  options: { id?: string; query?: Query; signal?: AbortSignal } = {},
): Promise<T> {
  return call("GET", pattern, {
    query: options.query,
    signal: options.signal,
    params: options.id ? { id: options.id } : undefined,
  }) as Promise<T>;
}

export const session = () =>
  call("GET", "/v1/admin/auth/session") as Promise<AdminSession>;
export const login = (email: string, password: string) =>
  call("POST", "/v1/admin/auth/login", {
    body: { email, password },
  }) as Promise<AdminSession>;
export const requestAccess = (email: string) =>
  call("POST", "/v1/admin/auth/request-access", { body: { email } });
export const setPassword = (token: string, password: string) =>
  call("POST", "/v1/admin/auth/set-password", {
    body: { token, password },
  }) as Promise<AdminSession>;
export const logout = () => call("POST", "/v1/admin/auth/logout");

export const checkAi = () =>
  call("POST", "/v1/admin/ai-check") as Promise<AdminAiCheck>;
export const informBalance = (amountUsd: number) =>
  call("POST", "/v1/admin/ai-balance", {
    body: { amountUsd },
  }) as Promise<AdminBalance>;
export const platformQr = () =>
  call(
    "POST",
    "/v1/admin/whatsapp/platform/qr",
  ) as Promise<AdminPlatformWhatsapp>;

export const suspendUser = (id: string, reason: string) =>
  call("POST", "/v1/admin/users/:id/suspend", {
    params: { id },
    body: { reason },
  });
export const createSupportPassword = (id: string, reason: string) =>
  call("POST", "/v1/admin/users/:id/support-password", {
    params: { id },
    body: { reason: reason || undefined },
  }) as Promise<AdminSupportPassword>;
export const reactivateUser = (id: string) =>
  call("POST", "/v1/admin/users/:id/reactivate", { params: { id } });
export const changeFeature = (
  feature: FeatureKey,
  userIds: string[],
  enabled: boolean,
) =>
  call("POST", "/v1/admin/features/:id", {
    params: { id: feature },
    body: { userIds, enabled },
  }) as Promise<AdminFeatureChangeResult>;
export const signOutUser = (id: string) =>
  call("POST", "/v1/admin/users/:id/sign-out", { params: { id } });
