"use client";

import {
  type ChangeEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { Button } from "@/shared/ui/Button";
import { showToast } from "@/shared/ui/toastBus";

import { loyaltyError } from "./loyaltyCopy";
import { LogoError, prepareLogo } from "./prepareLogo";

/** A logo, ou o que entra no lugar dela quando não há ou não abre. */
export function BusinessLogoImage({
  children = null,
  logo,
}: {
  children?: ReactNode;
  logo: string | null | undefined;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!logo || broken === logo) return children;
  return (
    // O nome do negócio está sempre escrito ao lado.
    // eslint-disable-next-line @next/next/no-img-element -- vem dentro da resposta, sem endereço para otimizar.
    <img
      alt=""
      className="business-logo"
      onError={() => setBroken(logo)}
      src={logo}
    />
  );
}

export interface BusinessLogoState {
  failed: boolean;
  logo: string | null;
  ready: boolean;
  retry: () => void;
  setLogo: (logo: string | null) => void;
}

/** A logo guardada. Falha não trava a tela: o cartão mostra as iniciais. */
export function useBusinessLogo(): BusinessLogoState {
  const [logo, setValue] = useState<string | null>(null);
  const [status, setStatus] = useState<"failed" | "loading" | "ready">(
    "loading",
  );
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getProductServices()
      .loyalty.logo(controller.signal)
      .then((saved) => {
        if (controller.signal.aborted) return;
        setValue(saved.logo);
        setStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("failed");
      });
    return () => controller.abort();
  }, [attempt]);
  const setLogo = useCallback((next: string | null) => {
    setValue(next);
    setStatus("ready");
  }, []);
  const retry = useCallback(() => {
    setStatus("loading");
    setAttempt((value) => value + 1);
  }, []);
  return {
    failed: status === "failed",
    logo,
    ready: status === "ready",
    retry,
    setLogo,
  };
}

/**
 * Enviar, trocar ou tirar a logo (D-252). Grava na hora, fora do "Salvar" da
 * tela: ela é do negócio, e não da regra de um cartão.
 */
export function LogoField({ state }: { state: BusinessLogoState }) {
  const { failed, logo, ready, retry, setLogo } = state;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"remove" | "send" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(
    kind: "remove" | "send",
    work: () => Promise<{ logo: string | null }>,
    message: string,
  ) {
    setBusy(kind);
    setError(null);
    try {
      setLogo((await work()).logo);
      showToast(message);
    } catch (caught) {
      setError(
        caught instanceof LogoError
          ? caught.message
          : loyaltyError(caught, "Não foi possível salvar a logo. Tente de novo."),
      );
    } finally {
      setBusy(null);
    }
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Escolher o mesmo arquivo de novo, depois de um erro, também conta.
    event.target.value = "";
    if (!file) return;
    void run(
      "send",
      async () =>
        getProductServices().loyalty.saveLogo(await prepareLogo(file)),
      logo ? "Logo trocada." : "Logo salva.",
    );
  }

  return (
    <div aria-label="Logo" className="logo-field" role="group">
      <span className="label">Logo</span>
      <div>
        <BusinessLogoImage logo={logo} />
        {failed ? (
          <Button onClick={retry} type="button" variant="secondary">
            Carregar a logo de novo
          </Button>
        ) : (
          <Button
            disabled={!ready || busy === "remove"}
            loading={busy === "send"}
            onClick={() => input.current?.click()}
            type="button"
            variant="secondary"
          >
            {logo ? "Trocar logo" : "Escolher imagem"}
          </Button>
        )}
        {logo && (
          <Button
            disabled={busy === "send"}
            loading={busy === "remove"}
            onClick={() =>
              void run(
                "remove",
                () => getProductServices().loyalty.removeLogo(),
                "Logo retirada.",
              )
            }
            type="button"
            variant="tertiary"
          >
            Tirar
          </Button>
        )}
      </div>
      <input
        accept="image/*"
        aria-label="Arquivo da logo"
        hidden
        onChange={choose}
        ref={input}
        type="file"
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <p className="return-settings-help">
        Aparece no cartão, na página da cliente e no convite. Vale na hora, sem
        precisar salvar.
      </p>
    </div>
  );
}
