import Image from "next/image";
import type { ReactNode } from "react";

import { Icon } from "@/shared/icons/Icon";

export type LinkMode = "PAIRING_CODE" | "QR";

export type LinkingState = {
  expiresAt: string | null;
  // O QR sumiu e o número ainda não apareceu conectado: é o intervalo entre o
  // celular ler o código e a sessão abrir.
  finishing?: boolean;
  mode: LinkMode;
  pairingCode: string | null;
  qrcode: string | null;
};

const QR_STEPS: ReactNode[] = [
  <>
    Abra o <strong>WhatsApp</strong> no seu celular
  </>,
  <>
    Toque em <strong>⋮</strong> ou <strong>Configurações</strong> ›{" "}
    <strong>Dispositivos conectados</strong>
  </>,
  <>
    Toque em <strong>Conectar dispositivo</strong>
  </>,
  <>Aponte a câmera para este QR Code</>,
];

const CODE_STEPS: ReactNode[] = [
  <>Copie o código acima</>,
  <>
    Abra o <strong>WhatsApp</strong> no seu celular
  </>,
  <>
    Toque em <strong>⋮</strong> ou <strong>Configurações</strong> ›{" "}
    <strong>Dispositivos conectados</strong>
  </>,
  <>
    <strong>Conectar dispositivo</strong> ›{" "}
    <strong>Conectar com número de telefone</strong>
  </>,
  <>Digite o código e volte para a Avenly</>,
];

export function normalizeQrCode(value: string): string {
  return value.startsWith("data:") ? value : `data:image/png;base64,${value}`;
}

/**
 * Conexão no onboarding (quadro 4.3), depois do consentimento: uma tela só, em
 * que tudo o que pode acontecer com o código — gerando, na tela, lido,
 * expirado, falhou — troca o conteúdo da mesma moldura. A pessoa nunca volta
 * uma etapa porque o código venceu (D-214).
 */
export function WhatsAppLinkView({
  busy,
  copyStatus,
  error,
  expired,
  linking,
  mode,
  onCopy,
  onModeChange,
  onPhoneChange,
  onStart,
  phone,
  phoneError,
}: {
  busy: boolean;
  copyStatus: "copied" | "failed" | null;
  error: string | null;
  expired: boolean;
  linking: LinkingState | null;
  mode: LinkMode;
  onCopy: () => void;
  onModeChange: (mode: LinkMode) => void;
  onPhoneChange: (value: string) => void;
  onStart: () => void;
  phone: string;
  phoneError: string | null;
}) {
  if (mode === "QR") {
    const waiting = Boolean(linking?.qrcode);
    const finishing = Boolean(linking?.finishing);
    return (
      <div className="whatsapp-link">
        <p className="whatsapp-link-lead">
          O QR Code é lido pelo celular onde está o WhatsApp do negócio.
        </p>
        <div className="whatsapp-link-card">
          <div className="whatsapp-link-qr">
            {error ? (
              <QrNotice
                action="Tentar novamente"
                busy={busy}
                text={error}
                onAction={onStart}
              />
            ) : expired ? (
              <QrNotice
                action="Gerar novo QR Code"
                busy={busy}
                text="O QR Code expirou."
                onAction={onStart}
              />
            ) : linking?.qrcode ? (
              <Image
                alt="QR Code para vincular o WhatsApp"
                height={220}
                src={normalizeQrCode(linking.qrcode)}
                unoptimized
                width={220}
              />
            ) : (
              <div className="whatsapp-link-pending">
                <span aria-hidden="true" className="spinner" />
                <span>{finishing ? "Quase lá…" : "Gerando o QR Code…"}</span>
              </div>
            )}
          </div>
          <div className="whatsapp-link-guide">
            <p className="whatsapp-link-eyebrow">
              Escaneie com o WhatsApp do negócio
            </p>
            <LinkSteps steps={QR_STEPS} />
          </div>
        </div>
        {(waiting || finishing) && <WaitingRow finishing={finishing} />}
        <button
          className="btn btn-secondary whatsapp-link-switch"
          disabled={busy}
          type="button"
          onClick={() => onModeChange("PAIRING_CODE")}
        >
          Conectar com código, sem câmera
        </button>
      </div>
    );
  }

  return (
    <div className="whatsapp-link">
      {linking?.pairingCode ? (
        <>
          <div className="whatsapp-link-code">
            <span className="whatsapp-link-eyebrow">Seu código</span>
            <strong>{linking.pairingCode}</strong>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={onCopy}
            >
              Copiar código
            </button>
            {copyStatus === "copied" && (
              <p className="field-help" role="status">
                Código copiado
              </p>
            )}
            {copyStatus === "failed" && (
              <p className="field-help is-error" role="alert">
                Não foi possível copiar. Copie o código acima à mão.
              </p>
            )}
          </div>
          <LinkSteps steps={CODE_STEPS} />
          <WaitingRow finishing={false} />
          <a
            className="btn btn-secondary whatsapp-link-switch"
            href="whatsapp://send"
            rel="noopener noreferrer"
            target="_blank"
          >
            Abrir WhatsApp
          </a>
          <button
            className="onboarding-link-action"
            disabled={busy}
            type="button"
            onClick={() => onModeChange("PAIRING_CODE")}
          >
            Corrigir o número
          </button>
        </>
      ) : (
        <>
          <p className="whatsapp-link-lead">
            Geramos um código para você digitar no WhatsApp, sem usar a câmera.
          </p>
          {expired && (
            <p className="field-help is-error" role="alert">
              O código expirou.
            </p>
          )}
          <PairingPhoneField
            error={phoneError}
            value={phone}
            onChange={onPhoneChange}
            onSubmit={onStart}
          />
          {error && (
            <p className="field-help is-error" role="alert">
              {error}
            </p>
          )}
          <button
            className="btn btn-primary whatsapp-link-switch"
            disabled={busy}
            type="button"
            onClick={onStart}
          >
            {busy
              ? "Gerando..."
              : expired
                ? "Gerar novo código"
                : "Gerar código"}
          </button>
          <button
            className="onboarding-link-action"
            disabled={busy}
            type="button"
            onClick={() => onModeChange("QR")}
          >
            Conectar com QR Code
          </button>
        </>
      )}
    </div>
  );
}

/** Campo do número no modo código, com o erro ligado a ele. Enter gera o
 * código em vez de enviar o formulário da etapa que está em volta. */
export function PairingPhoneField({
  error,
  onChange,
  onSubmit,
  value,
}: {
  error: string | null;
  onChange: (value: string) => void;
  onSubmit: () => void;
  value: string;
}) {
  return (
    <div className={`field${error ? " field-error" : ""}`}>
      <label className="label" htmlFor="whatsapp-phone">
        Seu número de WhatsApp com DDD
      </label>
      <input
        aria-describedby={error ? "whatsapp-phone-error" : undefined}
        aria-invalid={error ? true : undefined}
        autoComplete="tel-national"
        className="input"
        id="whatsapp-phone"
        inputMode="tel"
        placeholder="11999990000"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          onSubmit();
        }}
      />
      {error && (
        <span className="field-help" id="whatsapp-phone-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

function QrNotice({
  action,
  busy,
  onAction,
  text,
}: {
  action: string;
  busy: boolean;
  onAction: () => void;
  text: string;
}) {
  return (
    <div className="whatsapp-link-notice">
      <Icon name="refresh" />
      <p role="alert">{text}</p>
      <button
        className="btn btn-primary"
        disabled={busy}
        type="button"
        onClick={onAction}
      >
        {busy ? "Gerando..." : action}
      </button>
    </div>
  );
}

function LinkSteps({ steps }: { steps: ReactNode[] }) {
  return (
    <ol className="whatsapp-link-steps">
      {steps.map((step, index) => (
        <li key={index}>
          <span aria-hidden="true" className="whatsapp-link-step-number">
            {index + 1}
          </span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}

function WaitingRow({ finishing }: { finishing: boolean }) {
  return (
    <div className="settings-waiting-row" role="status">
      <span aria-hidden="true" className="settings-waiting-dot" />
      <span>
        {finishing
          ? "Verificando a conexão. Mantenha o WhatsApp aberto no celular."
          : "Aguardando conexão… detectamos sozinhos quando conectar."}
      </span>
    </div>
  );
}
