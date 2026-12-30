import type { PrismaClient } from "../../generated/prisma/client.js";
import { ALL_TENANTS, withDbScope } from "../../shared/db-scope.js";
import { toErrorMessage } from "../../shared/errors/app-error.js";
import { forgetOldAreaVisits } from "./customer-area-visits.js";
import { runLoyaltySweep } from "./loyalty-ledger.js";

/**
 * Varredura dos selos no próprio processo, no molde da conclusão automática
 * (D-008, D-247): o estado já está no banco, então uma falha se resolve na
 * passada seguinte. Duas instâncias ao mesmo tempo não duplicam selo — a
 * trava por negócio e os índices únicos decidem.
 */
export class LoyaltyLoop {
  private stopped = true;
  private timer?: NodeJS.Timeout;
  private cycle?: Promise<void>;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly pollIntervalMs: number,
    private readonly logger: {
      error(details: unknown, message?: string): void;
    },
  ) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.schedule(0);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.cycle;
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      const onError = (error: unknown) =>
        this.logger.error({ err: toErrorMessage(error) }, "Loyalty sweep failed");
      this.cycle = withDbScope(ALL_TENANTS, async () => {
        await runLoyaltySweep(this.prisma, { onError });
        await forgetOldAreaVisits(this.prisma);
      })
        .then(() => undefined, onError)
        .then(() => this.schedule(this.pollIntervalMs));
    }, delayMs);
    this.timer.unref?.();
  }
}
