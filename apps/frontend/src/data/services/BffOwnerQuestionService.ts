import { type BffHttpClient, routeSchema } from "../http/BffHttpClient";
import type {
  OwnerQuestion,
  OwnerQuestionAnswerResult,
} from "../mappers/publicApiSchemas";

export interface AnswerOwnerQuestionInput {
  answer: "NO" | "YES";
  /** O que a cliente recebe. */
  text: string;
  /** Dia e hora liberados só para esta cliente. */
  date?: string;
  startTime?: string;
}

/** Perguntas da IA que esperam um Sim ou um Não (D-237). */
export class BffOwnerQuestionService {
  constructor(private readonly http: BffHttpClient) {}

  list(signal?: AbortSignal) {
    return this.http.request({
      path: "/v1/owner-questions",
      schema: routeSchema<OwnerQuestion[]>("GET", "/v1/owner-questions"),
      signal,
    });
  }

  answer(id: string, input: AnswerOwnerQuestionInput) {
    return this.http.request({
      body: input,
      method: "POST",
      path: `/v1/owner-questions/${encodeURIComponent(id)}/answer`,
      schema: routeSchema<OwnerQuestionAnswerResult>(
        "POST",
        "/v1/owner-questions/:id/answer",
      ),
    });
  }
}
