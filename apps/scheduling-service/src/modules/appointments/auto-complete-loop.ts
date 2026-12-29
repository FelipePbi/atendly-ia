import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { ALL_TENANTS, withDbScope } from "../../shared/db-scope.js";
import { toErrorMessage } from "../../shared/errors/app-error.js";
import { databaseNow } from "../calendar/write-policy.js";
import { completeAppointmentWithin } from "./appointment-lifecycle-service.js";

/**
 * Conclusão automática (Goal008, D-008): job no banco do dono, sem fila nem
 * serviço novo. O lease é `pg_try_advisory_xact_lock`, não bloqueante e preso
 * à transação da própria varredura — libera sozinho no commit ou rollback,
 * então uma instância que trava não segura o lease para sempre. Duas
 * instâncias correndo o loop ao mesmo tempo nunca processam a mesma janela:
 * quem não consegue o lock devolve sem tocar em nada.
 */
const AUTO_COMPLETE_LOCK_KEY = "scheduling:auto-complete";

export interface AutoCompleteSweepResult {
  /** `false` quando outra instância já segurava o lease nesta rodada. */
  locked: boolean;
  completed: number;
}

/** Atendimentos concluídos por transação. */
export const AUTO_COMPLETE_BATCH_SIZE = 25;
/** Lotes por varredura; o que sobrar fica para a próxima. */
const AUTO_COMPLETE_MAX_BATCHES = 200;
const AUTO_COMPLETE_TIMEOUT_MS = 30_000;

/**
 * Varre em lotes. Uma transação só para tudo estourava o prazo quando a
 * importação trazia o histórico inteiro (2.053 atendimentos passados, 27/12/2026):
 * desfazia o que tinha feito e recomeçava a cada minuto, e nada mais era
 * concluído — nem o de hoje. Um atendimento que falha não segura os outros: o
 * lote dele é refeito um a um e o defeituoso é pulado nesta varredura.
 */
export async function runAutoCompleteSweep(
  prisma: PrismaClient,
  options: { graceMinutes: number; onError?: (error: unknown) => void },
): Promise<AutoCompleteSweepResult> {
  const skipped: string[] = [];
  let completed = 0;
  let size = AUTO_COMPLETE_BATCH_SIZE;
  let retryUntil = 0;
  for (let batch = 0; batch < AUTO_COMPLETE_MAX_BATCHES; batch += 1) {
    const ids: string[] = [];
    try {
      const result = await completeBatch(prisma, {
        graceMinutes: options.graceMinutes,
        ids,
        size,
        skipped,
      });
      if (!result.locked) return { locked: completed > 0, completed };
      completed += result.completed;
      if (ids.length < size) return { locked: true, completed };
      if (size === 1 && --retryUntil <= 0) size = AUTO_COMPLETE_BATCH_SIZE;
    } catch (error) {
      // Falhou antes de ler o lote: é o banco, não um atendimento.
      if (ids.length === 0) throw error;
      if (size === 1) {
        skipped.push(...ids);
        options.onError?.(error);
        retryUntil -= 1;
        if (retryUntil <= 0) size = AUTO_COMPLETE_BATCH_SIZE;
      } else {
        size = 1;
        retryUntil = ids.length;
      }
    }
  }
  return { locked: true, completed };
}

/**
 * Um lote, em uma única transação: os atendimentos confirmados cujo término
 * venceu há `graceMinutes` (relógio do banco) e os conclui com origem
 * `AUTO`. Nunca toca `CANCELLED` nem `NO_SHOW` — o filtro é `status =
 * 'CONFIRMED'`, o mesmo que `completeAppointmentWithin` já exige — e repetir
 * a varredura sobre o mesmo atendimento não duplica efeito nem evento.
 */
async function completeBatch(
  prisma: PrismaClient,
  options: {
    graceMinutes: number;
    /** Preenchida com o que o lote leu, também quando ele falha. */
    ids: string[];
    size: number;
    skipped: readonly string[];
  },
): Promise<AutoCompleteSweepResult> {
  return prisma.$transaction(
    async (transaction) => {
      const lockRows = await transaction.$queryRaw<Array<{ locked: boolean }>>(
        Prisma.sql`SELECT pg_try_advisory_xact_lock(hashtext(${AUTO_COMPLETE_LOCK_KEY})) AS locked`,
      );
      if (!lockRows[0]?.locked) return { locked: false, completed: 0 };

      const now = await databaseNow(transaction);
      const cutoff = new Date(now.getTime() - options.graceMinutes * 60_000);
      const due = await transaction.appointment.findMany({
        where: {
          status: "CONFIRMED",
          endAt: { lte: cutoff },
          ...(options.skipped.length > 0
            ? { id: { notIn: [...options.skipped] } }
            : {}),
        },
        // O mais recente primeiro: o atendimento de hoje não espera o histórico.
        orderBy: [{ endAt: "desc" }, { id: "asc" }],
        take: options.size,
      });
      options.ids.push(...due.map((appointment) => appointment.id));

      let completed = 0;
      for (const appointment of due) {
        const outcome = await completeAppointmentWithin(transaction, {
          tenantId: appointment.tenantId,
          appointmentId: appointment.id,
          origin: "AUTO",
          actor: null,
          now,
        });
        if (outcome.applied) completed += 1;
      }
      return { locked: true, completed };
    },
    { timeout: AUTO_COMPLETE_TIMEOUT_MS },
  );
}

export interface AutoCompleteLoopLogger {
  error(details: unknown, message?: string): void;
}

const noopLogger: AutoCompleteLoopLogger = { error: () => undefined };

export interface AutoCompleteLoopOptions {
  pollIntervalMs: number;
  graceMinutes: number;
}

/**
 * Loop no próprio processo do Scheduling (D-008): sem broker nem serviço
 * novo. `runOnce` é a rotina invocável isoladamente — por teste ou por rota
 * interna — sem depender do agendamento do timer.
 */
export class AutoCompleteLoop {
  private stopped = true;
  private timer?: NodeJS.Timeout;
  private cycle?: Promise<void>;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly options: AutoCompleteLoopOptions,
    private readonly logger: AutoCompleteLoopLogger = noopLogger,
  ) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.schedule(0);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    await this.cycle?.catch(() => undefined);
  }

  async runOnce(): Promise<AutoCompleteSweepResult> {
    return runAutoCompleteSweep(this.prisma, {
      graceMinutes: this.options.graceMinutes,
      onError: (error) =>
        this.logger.error(
          { err: toErrorMessage(error) },
          "Auto-complete skipped an appointment",
        ),
    });
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.cycle = withDbScope(ALL_TENANTS, () => this.runOnce())
        .catch((error) => {
          this.logger.error(
            { err: toErrorMessage(error) },
            "Auto-complete sweep failed",
          );
        })
        .then(() => {
          this.schedule(this.options.pollIntervalMs);
        });
    }, delayMs);
    this.timer.unref?.();
  }
}
