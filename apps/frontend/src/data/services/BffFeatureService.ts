import { type BffHttpClient, routeSchema } from "../http/BffHttpClient";
import type { FeatureList } from "../mappers/publicApiSchemas";

/** Funções que a administração liberou para esta conta (D-248). */
export class BffFeatureService {
  constructor(private readonly http: BffHttpClient) {}

  list(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/features",
      schema: routeSchema<FeatureList>("GET", "/v1/features"),
      signal,
    });
  }
}
