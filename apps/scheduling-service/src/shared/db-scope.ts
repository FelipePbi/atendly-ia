import { AsyncLocalStorage } from "node:async_hooks";

import type { FastifyInstance } from "fastify";
import pg from "pg";

/**
 * Negócio em nome do qual o banco é lido e gravado (D-246).
 *
 * As tabelas de negócio têm Row-Level Security com `FORCE`: o PostgreSQL só
 * devolve e só aceita linha cujo `tenantId` é o de `app.tenant_id`. É a segunda
 * tranca — a primeira continua sendo o `tenantId` em cada consulta — e vale
 * também para a consulta que alguém esquecer de filtrar.
 *
 * O valor nunca vem do cliente: quem o define é a autenticação, depois de
 * provar quem chama. Sem contexto o banco não devolve nada.
 *
 * `ALL_TENANTS` é o acesso explícito a todos os negócios, para a área
 * administrativa e para o trabalho de fundo que varre a fila de todos.
 */
export const ALL_TENANTS = "*";

interface DbScope {
  tenantId: string | undefined;
}

const storage = new AsyncLocalStorage<DbScope>();

/** Roda `work` com o banco restrito a um negócio (ou a `ALL_TENANTS`). */
export function withDbScope<T>(tenantId: string, work: () => T): T {
  if (!tenantId) throw new Error("A database scope needs a tenant.");
  return storage.run({ tenantId }, work);
}

declare module "fastify" {
  interface FastifyRequest {
    /** Negócio a que o banco está restrito nesta requisição (D-246). */
    dbScope: DbScope;
  }
}

/**
 * Abre um contexto vazio por requisição: o banco nega tudo até a autenticação
 * decidir. Ler o corpo perde o contexto assíncrono, então ele é retomado antes
 * dos `preHandler`. Precisa vir antes de qualquer hook que o restrinja.
 */
export function registerRequestDbScope(app: FastifyInstance): void {
  if (app.hasRequestDecorator("dbScope")) return;
  app.decorateRequest("dbScope");
  app.addHook("onRequest", (request, _reply, done) => {
    request.dbScope = { tenantId: undefined };
    storage.run(request.dbScope, done);
  });
  app.addHook("preValidation", (request, _reply, done) => {
    storage.run(request.dbScope, done);
  });
}

/** Restringe o resto da requisição a um negócio, depois de autenticada. */
export function setDbScope(tenantId: string): void {
  // `*` só por `openDbScope`: um cabeçalho nunca vira acesso a todos.
  if (!tenantId || tenantId === ALL_TENANTS) {
    throw new Error("A database scope needs one tenant.");
  }
  currentScope().tenantId = tenantId;
}

/** Libera todos os negócios para o resto da requisição. Só para a plataforma. */
export function openDbScope(): void {
  currentScope().tenantId = ALL_TENANTS;
}

function currentScope(): DbScope {
  const scope = storage.getStore();
  if (!scope) throw new Error("There is no database scope to restrict.");
  return scope;
}

const appliedScope = new WeakMap<object, string>();

/**
 * Pool que entrega cada conexão já restrita ao contexto de quem a pediu. A
 * conexão é compartilhada entre negócios, então o valor é conferido a cada
 * entrega; uma transação fica com a mesma conexão do começo ao fim.
 */
class ScopedPool extends pg.Pool {
  override connect(): Promise<pg.PoolClient>;
  override connect(
    callback: (
      error: Error | undefined,
      client: pg.PoolClient | undefined,
      done: (release?: unknown) => void,
    ) => void,
  ): void;
  override connect(
    callback?: (
      error: Error | undefined,
      client: pg.PoolClient | undefined,
      done: (release?: unknown) => void,
    ) => void,
  ): Promise<pg.PoolClient> | void {
    const ready = this.scopedClient(storage.getStore()?.tenantId);
    if (!callback) return ready;
    ready.then(
      (client) =>
        callback(undefined, client, (release) =>
          client.release(release as boolean | Error | undefined),
        ),
      (error: Error) => callback(error, undefined, () => {}),
    );
  }

  private async scopedClient(
    tenantId: string | undefined,
  ): Promise<pg.PoolClient> {
    const client = await super.connect();
    // Sem contexto: volta ao valor da conexão, que em produção não existe.
    const wanted = tenantId ?? "";
    if ((appliedScope.get(client) ?? "") === wanted) return client;
    try {
      if (wanted) {
        await client.query("SELECT set_config('app.tenant_id', $1, false)", [
          wanted,
        ]);
      } else {
        await client.query("RESET app.tenant_id");
      }
      appliedScope.set(client, wanted);
      return client;
    } catch (error) {
      // Conexão em estado incerto não volta ao pool com o negócio de outro.
      client.release(true);
      throw error;
    }
  }
}

export function createScopedPool(connectionString: string): pg.Pool {
  const pool = new ScopedPool({ connectionString });
  // Conexão ociosa derrubada pelo servidor: o pool já a descarta.
  pool.on("error", () => {});
  return pool;
}

interface PrismaLoaderRequest {
  [REQUEST_SCOPE]?: DbScope;
}

interface PrismaLoader {
  request(input: PrismaLoaderRequest): Promise<unknown>;
  options: {
    batchBy: (input: PrismaLoaderRequest) => string | undefined;
    singleLoader: (input: PrismaLoaderRequest) => Promise<unknown>;
    batchLoader: (input: PrismaLoaderRequest[]) => Promise<unknown>;
  };
}

const REQUEST_SCOPE = Symbol("dbScope");
const NO_SCOPE: DbScope = Object.freeze({ tenantId: undefined });

/**
 * O Prisma junta os `findUnique` do mesmo instante, inclusive de requisições
 * diferentes, e roda todos no contexto da primeira. Aqui cada pedido guarda o
 * contexto de quem o fez: só se juntam os do mesmo negócio, e cada grupo roda
 * no contexto dele.
 *
 * Isto toca uma parte interna do Prisma. Se ela mudar numa atualização, o
 * serviço recusa subir em vez de misturar contexto em silêncio.
 */
export function isolatePrismaBatches<T extends object>(prisma: T): T {
  const loader = (prisma as { _requestHandler?: { dataloader?: PrismaLoader } })
    ._requestHandler?.dataloader;
  const options = loader?.options;
  if (
    !loader ||
    typeof loader.request !== "function" ||
    typeof options?.batchBy !== "function" ||
    typeof options.singleLoader !== "function" ||
    typeof options.batchLoader !== "function"
  ) {
    throw new Error(
      "Prisma changed its request loader: review isolatePrismaBatches before upgrading.",
    );
  }
  const request = loader.request.bind(loader);
  const { batchBy, singleLoader, batchLoader } = options;
  const scopeOf = (input: PrismaLoaderRequest) =>
    input[REQUEST_SCOPE] ?? NO_SCOPE;

  loader.request = (input) => {
    input[REQUEST_SCOPE] = storage.getStore() ?? NO_SCOPE;
    return request(input);
  };
  options.batchBy = (input) => {
    const batch = batchBy(input);
    return batch && `${scopeOf(input).tenantId ?? ""}|${batch}`;
  };
  options.singleLoader = (input) =>
    storage.run(scopeOf(input), () => singleLoader(input));
  options.batchLoader = (inputs) =>
    storage.run(scopeOf(inputs[0]), () => batchLoader(inputs));
  return prisma;
}
