import "dotenv/config";

import { z } from "zod";

const intEnv = (defaultValue: number) =>
  z.preprocess((value) => {
    if (value === undefined || value === null || value === "") return undefined;
    return Number(value);
  }, z.number().int().positive().default(defaultValue));

const stringEnv = (defaultValue = "") =>
  z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : value),
    z.string().default(defaultValue),
  );

const boolEnv = (defaultValue: boolean) =>
  z.preprocess((value) => {
    if (value === undefined || value === null || value === "") return undefined;
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      return ["1", "true", "yes", "on"].includes(value.toLowerCase());
    }
    return value;
  }, z.boolean().default(defaultValue));

const serviceTokenEnv = () =>
  z.preprocess(
    (value) =>
      typeof value === "string"
        ? value.trim().replace(/^Bearer\s+/iu, "")
        : value,
    z.string().default(""),
  );

const envSchema = z.object({
  NODE_ENV: stringEnv("development"),
  PORT: intEnv(3003),
  DATABASE_URL: stringEnv(),
  // Raiz da derivação das credenciais internas quando não há valor explícito
  // por chamador. O valor bruto não é aceito como credencial.
  INTERNAL_SERVICE_TOKEN: serviceTokenEnv(),
  BFF_COMMAND_TOKEN: serviceTokenEnv(),
  AI_ORCHESTRATOR_COMMAND_TOKEN: serviceTokenEnv(),
  INTEGRATION_CREDENTIALS_KEY: stringEnv(),
  // Endereco publico da origem Minha Agenda (Goal060 §1): default e o host
  // real de producao, nao segredo. O leitor da origem usa sempre este valor,
  // mesmo quando a linha gravada guarda um `baseUrl` antigo do portal.
  MINHA_AGENDA_API_BASE_URL: stringEnv("https://api.minhaagendaapp.com.br"),
  // Identificacao do app do portal Minha Agenda (Goal060 §1, Goal082): vai no
  // cabecalho `Authorization: Basic` do login, igual para todo negocio, fornecida
  // pela operacao da Avenly e nunca pedida a pessoa. Aceita com ou sem o
  // prefixo `Basic `. Sem valor, o servico sobe com um aviso no log e conectar
  // a Minha Agenda sai MINHA_AGENDA_NOT_CONFIGURED; se o portal a recusar, sai
  // MINHA_AGENDA_CLIENT_REJECTED.
  MINHA_AGENDA_OAUTH_CLIENT_CREDENTIAL: stringEnv(),
  // Politica unica de escrita da agenda (Goal008): quantas vezes uma
  // transacao Serializable e tentada antes de devolver erro proprio diante de
  // aborto serializavel (40001/40P01/P2034). Uma tentativa e o comportamento
  // sem retry; as tentativas do padrao esperam cada vez mais, ate 400 ms.
  CALENDAR_WRITE_MAX_ATTEMPTS: intEnv(8),
  // Hold de confirmacao (Goal008): por quantos segundos um horario fica
  // reservado enquanto a confirmacao acontece. O padrao e os cinco minutos da
  // regra de produto; a vigencia continua sendo decidida pelo relogio do
  // banco, este valor so define o TTL somado a `now()` na criacao.
  CALENDAR_HOLD_TTL_SECONDS: intEnv(300),
  // Conclusao automatica (Goal008): liga o loop que marca COMPLETED, com
  // origem AUTO, os atendimentos confirmados cujo termino venceu ha
  // `CALENDAR_AUTO_COMPLETE_GRACE_MINUTES` (relogio do banco). Desligavel
  // por variavel para operacao ou para os testes de integracao que nao
  // querem o loop competindo com o cenario.
  CALENDAR_AUTO_COMPLETE_ENABLED: boolEnv(true),
  CALENDAR_AUTO_COMPLETE_GRACE_MINUTES: intEnv(30),
  CALENDAR_AUTO_COMPLETE_POLL_INTERVAL_MS: intEnv(60_000),
  // Selos da Fidelidade (D-247): de quanto em quanto tempo a varredura procura
  // visita concluída de um dia já terminado.
  LOYALTY_SWEEP_ENABLED: boolEnv(true),
  LOYALTY_SWEEP_POLL_INTERVAL_MS: intEnv(600_000),
  // Tetos de série finita (Goal009): nenhuma série de bloqueio/compromisso
  // nem de atendimento nasce sem limite. Configuráveis porque o teto é
  // decisão operacional, não invariante de domínio.
  BLOCK_SERIES_MAX_OCCURRENCES: intEnv(104),
  APPOINTMENT_SERIES_MAX_OCCURRENCES: intEnv(52),
  // Lease da execucao da importacao (Goal010): por quantos segundos uma
  // instancia detem a sessao antes de o lease vencer e ficar reivindicavel
  // por outra. Como no hold, a vigencia e decidida pelo relogio do banco;
  // este valor so define o TTL somado a `now()` na reivindicacao e em cada
  // renovacao. Curto demais faz o lote ser roubado no meio; longo demais
  // atrasa a retomada depois de uma queda.
  IMPORT_LEASE_TTL_SECONDS: intEnv(120),
  // Reivindicação das intenções de envio ao cliente (Goal021). Os dois tetos
  // existem para que uma importação recém-concluída não vire rajada: o de
  // lote limita a varredura inteira, e o por negócio impede que um único
  // tenant ocupe o lote todo enquanto os demais esperam.
  NOTIFICATION_CLAIM_BATCH_LIMIT: intEnv(100),
  NOTIFICATION_CLAIM_TENANT_LIMIT: intEnv(20),
  // Lease da entrega (Goal021), no mesmo espírito de `IMPORT_LEASE_TTL_SECONDS`:
  // a vigência é decidida pelo relógio do banco, e este valor só define o TTL
  // somado a `now()` na reivindicação e em cada renovação. Curto demais faz a
  // intenção ser devolvida no meio da entrega; longo demais atrasa a retomada
  // depois de uma queda.
  NOTIFICATION_LEASE_TTL_SECONDS: intEnv(120),
  // Quantas tentativas uma intenção gasta antes de virar falha auditável com
  // `ATTEMPTS_EXHAUSTED`. Ela nunca desaparece: esgotada, fica registrada.
  NOTIFICATION_MAX_ATTEMPTS: intEnv(3),
  // Janela de ajuste da recorrência de atendimento (Goal009): quantos dias
  // para trás/frente do intervalo alvo o preview busca o horário disponível
  // mais próximo antes de reportar a ocorrência como não encontrável.
  APPOINTMENT_SERIES_ADJUST_WINDOW_DAYS: intEnv(3),
});

export const env = envSchema.parse(process.env);

if (env.NODE_ENV === "production") {
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL must be configured in production.");
  }

  const hasExplicitClientTokens =
    Boolean(env.BFF_COMMAND_TOKEN) &&
    Boolean(env.AI_ORCHESTRATOR_COMMAND_TOKEN);
  if (!hasExplicitClientTokens && env.INTERNAL_SERVICE_TOKEN.length < 32) {
    throw new Error(
      "INTERNAL_SERVICE_TOKEN must contain at least 32 characters in production when per-caller tokens are not configured.",
    );
  }

  if (!env.INTEGRATION_CREDENTIALS_KEY) {
    throw new Error(
      "INTEGRATION_CREDENTIALS_KEY must be configured in production.",
    );
  }
}
