"use client";

import { useEffect, useState } from "react";

import { type AreaDesign, BffHttpError, type CustomerArea } from "@/data";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { useHashCode } from "@/shared/runtime/useHashCode";

import { rememberedLook, rememberLook, useBrowserColor } from "./areaLook";
import { AreaOpening } from "./AreaOpening";
import { areaColors, areaStyle } from "./areaPalette";
import { AreaSettings } from "./AreaSettings";
import { CustomerAreaView } from "./CustomerAreaView";
import { useCustomerPhoto } from "./CustomerPhoto";
import { CustomerRecap } from "./CustomerRecap";
import { SkyButton } from "./SkyButton";
import { noteAreaAction, useAreaVisits } from "./useAreaVisits";
import { useOpening } from "./useOpening";
import { useSky } from "./useSky";

const RECAP_SEEN = "avenly.recap-seen";

/** Na primeira vez neste aparelho ela abre sozinha: foi o que a cliente pediu. */
function firstRecap(year: number): boolean {
  try {
    if (localStorage.getItem(RECAP_SEEN) === String(year)) return false;
    localStorage.setItem(RECAP_SEEN, String(year));
    return true;
  } catch {
    // Navegação privada: fica o botão na página.
    return false;
  }
}

type State =
  | { status: "error" }
  | { status: "invalid" }
  | { status: "loading" }
  | { area: CustomerArea; status: "ready" };

/**
 * Página da cliente (D-247), só de consulta. Tudo que mexe na agenda abre o
 * WhatsApp do negócio com a mensagem pronta: quem tiver o link não muda nada
 * por aqui.
 */
export function CustomerAreaScreen() {
  const code = useHashCode();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; state: State } | null>(
    null,
  );
  const key = `${attempt}:${code ?? ""}`;

  useEffect(() => {
    if (!code) return;
    const controller = new AbortController();
    const show = (state: State) => {
      if (!controller.signal.aborted) setLoaded({ key, state });
    };
    getProductServices()
      .loyalty.customerArea(code, controller.signal)
      .then((area) => show({ area, status: "ready" }))
      .catch((caught: unknown) =>
        show({
          status:
            caught instanceof BffHttpError && caught.status === 404
              ? "invalid"
              : "error",
        }),
      );
    return () => controller.abort();
  }, [code, key]);

  const state: State =
    code === ""
      ? { status: "invalid" }
      : loaded?.key === key
        ? loaded.state
        : { status: "loading" };

  const ready = state.status === "ready";
  const phase = useOpening(ready);
  // O que ela salvou agora, e o que está só experimentando no painel.
  const [chosen, setChosen] = useState<AreaDesign | null>(null);
  const [trying, setTrying] = useState<AreaDesign | null>(null);
  const design =
    state.status === "ready"
      ? (chosen ?? state.area.appearance.page)
      : null;
  const locked =
    state.status === "ready" && !state.area.appearance.customerLook;
  // Lida depois de montar: o servidor não sabe qual foi a última cor.
  const [last, setLast] = useState<ReturnType<typeof rememberedLook>>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só existe no navegador.
    setLast(rememberedLook());
  }, []);
  useEffect(() => {
    if (design) rememberLook(design, locked);
  }, [design, locked]);
  // Com o visual travado pela profissional, a cliente escolhe só dia ou noite.
  const hasSky =
    state.status === "ready"
      ? !state.area.appearance.customerLook
      : last?.sky === true;
  const base = trying ?? design ?? last;
  const sky = useSky(hasSky ? (base?.theme ?? null) : null);
  const night = hasSky ? sky.night : undefined;
  const look = base && { color: base.color, night, theme: base.theme };
  const waiting = state.status === "loading" || ready;
  const edge = look && areaColors(look).paper;
  useBrowserColor(waiting ? look : null, phase !== "loading");

  // Só depois de a página existir na tela: é ela que ele observa.
  useAreaVisits(phase !== "loading" ? (code ?? null) : null);

  const recap = state.status === "ready" ? state.area.recap : null;
  const [recapOpen, setRecapOpen] = useState(false);
  const recapYear = recap?.year;
  useEffect(() => {
    if (phase !== "done" || !recapYear || !firstRecap(recapYear)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- depende do que o aparelho guardou.
    setRecapOpen(true);
    noteAreaAction("RECAP");
  }, [phase, recapYear]);

  const photo = useCustomerPhoto(
    state.status === "ready" &&
      state.area.appearance.heroPhoto === "customer"
      ? (code ?? null)
      : null,
  );

  if (waiting) {
    return (
      <>
        <AreaOpening
          kind="card"
          label="Abrindo sua área..."
          look={look}
          phase={phase}
        />
        {/* Nasce de novo a cada cor: o Safari só lê a de um elemento novo. */}
        {edge && (
          <span
            aria-hidden="true"
            className="area-edge"
            key={edge}
            style={{ backgroundColor: edge }}
          />
        )}
        {state.status === "ready" && phase !== "loading" && (
          <div className="area-enter has-gear" data-phase={phase}>
            <CustomerAreaView
              area={{
                ...state.area,
                appearance: {
                  ...state.area.appearance,
                  page: trying ?? design ?? state.area.appearance.page,
                },
              }}
              // As cenas de cada modelo se montam do zero.
              key={(trying ?? design)?.theme}
              night={night}
              onRecap={() => setRecapOpen(true)}
              photo={photo}
            />
            {recap && recapOpen && (
              <CustomerRecap
                area={state.area}
                code={code ?? ""}
                onClose={() => setRecapOpen(false)}
                page={design ?? state.area.appearance.page}
                recap={recap}
              />
            )}
            {hasSky && look && (
              <div style={areaStyle(look)}>
                <SkyButton night={sky.night} onToggle={sky.toggle} />
              </div>
            )}
            <AreaSettings
              allowLook={state.area.appearance.customerLook}
              businessPage={state.area.businessPage}
              onPreview={setTrying}
              onSave={async (next) => {
                const { page } =
                  await getProductServices().loyalty.chooseCustomerAreaLook({
                    look: next,
                    token: code ?? "",
                  });
                setChosen(page);
                setTrying(null);
              }}
              page={design ?? state.area.appearance.page}
              night={night}
              photo={
                state.area.appearance.heroPhoto === "customer" ? photo : null
              }
            />
          </div>
        )}
      </>
    );
  }
  return (
    <main className="customer-area is-message">
      {state.status === "invalid" && (
        <>
          <h1>Este link não abre mais</h1>
          <p>Peça o link novo pelo WhatsApp de quem atende você.</p>
        </>
      )}
      {state.status === "error" && (
        <div role="alert">
          <h1>Não foi possível abrir</h1>
          <p>Confira sua internet e tente de novo.</p>
          <button
            className="area-btn"
            onClick={() => setAttempt((value) => value + 1)}
            type="button"
          >
            Tentar de novo
          </button>
        </div>
      )}
    </main>
  );
}
