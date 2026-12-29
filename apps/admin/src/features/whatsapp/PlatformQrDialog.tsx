"use client";

import type { AdminPlatformWhatsapp } from "@avenly-ia/public-api-contract";
import { useEffect, useState } from "react";

import { platformQr } from "@/lib/api";
import { Loading } from "@/ui/Brand";
import { Dialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";

const POLL_MS = 3_000;

/**
 * QR code do número oficial. O código troca sozinho a cada poucos segundos, e a
 * tela pede o vigente até o celular ler.
 */
export function PlatformQrDialog({
  ending,
  onClose,
}: {
  ending: string | null;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<AdminPlatformWhatsapp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const done =
    status?.state === "CONNECTED" || status?.state === "WRONG_NUMBER";

  useEffect(() => {
    if (done) return;
    let timer: number | undefined;
    let current = true;
    const poll = async () => {
      try {
        const next = await platformQr();
        if (!current) return;
        // Entre um código e outro vem um instante sem imagem: fica a anterior.
        setStatus((previous) => ({
          ...next,
          qrcode: next.qrcode ?? previous?.qrcode ?? null,
        }));
        setError(null);
      } catch (caught) {
        if (!current) return;
        setError(
          caught instanceof Error ? caught.message : "Não foi possível ler.",
        );
      }
      timer = window.setTimeout(() => void poll(), POLL_MS);
    };
    void poll();
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [done]);

  if (status?.state === "CONNECTED") {
    return (
      <Dialog onClose={onClose} title="Número conectado">
        <div className="adm-qr">
          <span className="adm-qr-done">
            <Icon name="check" />
          </span>
          <p role="status">O final {status.connectedEnding} está conectado.</p>
          <button className="btn btn-primary" onClick={onClose} type="button">
            Concluir
          </button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog onClose={onClose} title="Conectar o número oficial">
      <div className="adm-qr">
        {status?.state === "WRONG_NUMBER" ? (
          <p className="adm-check is-bad" role="alert">
            Conectou o final {status.connectedEnding}, e o número oficial
            termina em {ending}. No celular que leu, remova o aparelho conectado
            e tente de novo.
          </p>
        ) : (
          <>
            <ol className="adm-steps">
              <li>Abra o WhatsApp no celular do final {ending}.</li>
              <li>
                Toque em Dispositivos conectados e em Conectar dispositivo.
              </li>
              <li>Aponte a câmera para o código abaixo.</li>
            </ol>
            <div className="adm-qr-frame">
              {status?.qrcode ? (
                // eslint-disable-next-line @next/next/no-img-element -- imagem gerada na hora, em data URL
                <img
                  alt="QR code para conectar o número oficial"
                  src={status.qrcode}
                />
              ) : (
                <Loading label="Gerando o QR code" />
              )}
            </div>
            <p
              className={error ? "adm-check is-bad" : "adm-stat-hint"}
              role="status"
            >
              {error ??
                (status?.qrcode
                  ? "Aguardando a leitura. O código se renova sozinho."
                  : "Gerando o código…")}
            </p>
          </>
        )}
      </div>
    </Dialog>
  );
}
