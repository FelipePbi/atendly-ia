import type { PlatformWhatsAppSender } from "./PlatformWhatsAppSender.js";

interface WatchLogger {
  info(fields: Record<string, unknown>, message: string): void;
  error(fields: Record<string, unknown>, message: string): void;
}

/**
 * Vigia do numero oficial da Avenly.
 *
 * Sem ele nenhuma conta nova consegue fazer o teste real, e a queda so
 * aparecia quando alguem tentava (revisao de 2026-12-25). Escreve no log so
 * quando o estado muda, para o alerta nao virar ruido, e repete a queda a cada
 * hora enquanto ela durar.
 */
export class PlatformConnectionWatch {
  private timer: NodeJS.Timeout | null = null;
  private last: boolean | null = null;
  private lastAlertAt = 0;

  constructor(
    private readonly sender: Pick<PlatformWhatsAppSender, "isConnected">,
    private readonly logger: WatchLogger,
    private readonly options: { intervalMs: number; repeatAlertMs?: number },
    private readonly now: () => number = Date.now,
  ) {}

  start(): void {
    if (this.timer) return;
    void this.check();
    this.timer = setInterval(() => void this.check(), this.options.intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async check(): Promise<void> {
    const connected = await this.sender.isConnected().catch(() => null);
    if (connected === null) return;
    const repeatAfter = this.options.repeatAlertMs ?? 60 * 60_000;
    if (!connected) {
      if (
        this.last !== false ||
        this.now() - this.lastAlertAt >= repeatAfter
      ) {
        this.lastAlertAt = this.now();
        this.logger.error(
          { alert: "PLATFORM_WHATSAPP_OFFLINE" },
          "Platform WhatsApp number is logged out: no new business can run the activation test",
        );
      }
    } else if (this.last === false) {
      this.logger.info({}, "Platform WhatsApp number is connected again");
    }
    this.last = connected;
  }
}
