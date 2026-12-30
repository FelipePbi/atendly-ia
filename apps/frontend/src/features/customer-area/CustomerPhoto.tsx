"use client";

import { type ChangeEvent, type CSSProperties, useEffect, useRef, useState } from "react";

import type { CustomerAreaPhoto, CustomerAreaPhotoInput } from "@/data";
import { LogoError, prepareCover } from "@/features/loyalty/prepareLogo";
import { Icon } from "@/shared/icons/Icon";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Dialog } from "@/shared/ui/Dialog";

/**
 * A foto dela no topo da própria página (D-263): a do WhatsApp, a que ela
 * escolher ou nenhuma. A página não espera por ela, e uma falha só deixa a
 * imagem do modelo no lugar.
 */
export function useCustomerPhoto(token: string | null): {
  choose: (choice: CustomerAreaPhotoInput["choice"]) => Promise<void>;
  shown: CustomerAreaPhoto | null;
} {
  const [shown, setShown] = useState<CustomerAreaPhoto | null>(null);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    Promise.resolve()
      .then(() =>
        getProductServices().loyalty.customerAreaPhoto(
          token,
          controller.signal,
        ),
      )
      .then((next) => {
        if (!controller.signal.aborted) setShown(next);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [token]);
  return {
    choose: async (choice) => {
      if (!token) return;
      setShown(
        await getProductServices().loyalty.chooseCustomerAreaPhoto({
          choice,
          token,
        }),
      );
    },
    shown,
  };
}

/** Trocar, voltar à do WhatsApp ou esconder. Vale na hora. */
export function PhotoEditor({
  choose,
  shown,
  style,
}: {
  choose: (choice: CustomerAreaPhotoInput["choice"]) => Promise<void>;
  shown: CustomerAreaPhoto;
  /** Cores da página: a folha abre fora dela. */
  style: CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function run(choice: () => Promise<CustomerAreaPhotoInput["choice"]>) {
    setBusy(true);
    setError(null);
    try {
      await choose(await choice());
      setOpen(false);
    } catch (caught) {
      setError(
        caught instanceof LogoError
          ? caught.message
          : "Não foi possível trocar a foto. Tente de novo.",
      );
    } finally {
      setBusy(false);
    }
  }
  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file)
      void run(async () => ({ kind: "OWN", photo: await prepareCover(file) }));
  }

  return (
    <>
      <button
        className="area-photo-edit"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        type="button"
      >
        <Icon name="user" />
        {shown.photo ? "Trocar minha foto" : "Pôr minha foto"}
      </button>
      <Dialog
        onClose={() => !busy && setOpen(false)}
        open={open}
        title="Sua foto"
      >
        <div className="area-photo-sheet" style={style}>
          <p>
            Aparece no topo desta página, que só abre com o seu link.
          </p>
          <button
            className="area-btn"
            disabled={busy}
            onClick={() => input.current?.click()}
            type="button"
          >
            {busy ? "Salvando..." : "Escolher uma foto"}
          </button>
          {shown.source !== "WHATSAPP" && (
            <button
              className="area-btn is-quiet"
              disabled={busy}
              onClick={() => void run(async () => ({ kind: "WHATSAPP" }))}
              type="button"
            >
              Usar a do WhatsApp
            </button>
          )}
          {shown.source !== "HIDDEN" && (
            <button
              className="area-btn is-quiet"
              disabled={busy}
              onClick={() => void run(async () => ({ kind: "HIDDEN" }))}
              type="button"
            >
              Não mostrar foto minha
            </button>
          )}
          <input
            accept="image/*"
            aria-label="Arquivo da sua foto"
            hidden
            onChange={pick}
            ref={input}
            type="file"
          />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </Dialog>
    </>
  );
}
