"use client";

import { useEffect, useState } from "react";

import type { AreaDesign, RecapSettings } from "@/data";
import { DEFAULT_APPEARANCE } from "@/data";
import {
  announcementStory,
  recapAnnouncement,
} from "@/features/customer-area/recapCopy";
import { storyImage } from "@/features/customer-area/storyImage";
import { useFeature } from "@/shared/runtime/features";
import {
  getProductServices,
  useProductRuntime,
} from "@/shared/runtime/ProductRuntime";
import { showToast } from "@/shared/ui/toastBus";

import { plural } from "./loyaltyCopy";

/**
 * Retrospectiva (D-267), para a profissional: esconder ou mostrar, quantas
 * clientes a têm e o que postar. Nada sai para as clientes por aqui: quem quer
 * a sua pede no WhatsApp.
 */
export function RecapCard() {
  const allowed = useFeature("RECAP") === true;
  return allowed ? <Card /> : null;
}

function Card() {
  const { session } = useProductRuntime();
  const [data, setData] = useState<RecapSettings | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve()
      .then(() => getProductServices().loyalty.recap(controller.signal))
      .then((next) => {
        if (!controller.signal.aborted) setData(next);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  if (!data) return null;
  const { customers, on, open, used, visitsWithoutService, year } = data;
  const text = recapAnnouncement(year);

  async function toggle() {
    setBusy(true);
    try {
      setData(await getProductServices().loyalty.chooseRecap(!on));
    } catch {
      showToast("Não foi possível salvar. Tente de novo.", "danger");
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      showToast("Texto copiado.");
    } catch {
      showToast("Não foi possível copiar. Selecione o texto.", "danger");
    }
  }
  async function download() {
    setBusy(true);
    try {
      const page: AreaDesign = await getProductServices()
        .loyalty.appearance()
        .then((appearance) => appearance.page)
        .catch(() => DEFAULT_APPEARANCE.page);
      const blob = await storyImage(
        announcementStory(year, session?.businessProfile?.businessName ?? ""),
        page,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `retrospectiva-${year}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      showToast("Não foi possível criar a imagem. Tente de novo.", "danger");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="loyalty-recap"
      className="return-card loyalty-wide"
    >
      <div className="recap-card-head">
        <div>
          <h2 className="return-card-title" id="loyalty-recap">
            Retrospectiva {year}
          </h2>
          <p className="return-card-note">
            {!on
              ? "Escondida das clientes."
              : customers === 0
              ? "Nenhuma cliente tem 3 visitas neste ano ainda."
              : `${plural(customers, "cliente pode", "clientes podem")} ver como foi o ano com você e criar um story.`}{" "}
            {on &&
              (open
                ? "Fica no ar até 10/01."
                : "Aparece para elas em dezembro, até 10/01.")}
          </p>
        </div>
        <button
          aria-checked={on}
          aria-label="Mostrar a retrospectiva para as clientes"
          className="ai-sandbox-switch recap-switch"
          disabled={busy}
          onClick={() => void toggle()}
          role="switch"
          type="button"
        >
          <span aria-hidden="true" className="ai-sandbox-knob" />
        </button>
      </div>
      {(open || used.opened > 0) && customers > 0 && (
        <dl aria-label="Como as clientes usaram" className="recap-numbers">
          {[
            { name: "Abriram", value: used.opened },
            { name: "Compartilharam ou baixaram", value: used.shared },
            { name: "Puseram foto própria", value: used.ownPhoto },
          ].map(({ name, value }) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {visitsWithoutService > 0 && (
        <p className="return-card-note">
          {plural(visitsWithoutService, "visita está", "visitas estão")} sem
          serviço. {visitsWithoutService === 1 ? "Ela conta" : "Elas contam"} no
          total, mas não no serviço preferido.
        </p>
      )}
      {on && open && customers > 0 && (
        <>
          <p className="loyalty-post">{text}</p>
          <p className="return-card-note">
            Poste no status ou no Instagram. Quem mandar RETROSPECTIVA recebe da
            IA o link pessoal. Com a IA pausada, copie o link no perfil da
            cliente.
          </p>
          <div className="recap-card-actions">
            <button
              className="return-link-button"
              onClick={() => void copy()}
              type="button"
            >
              Copiar texto
            </button>
            <button
              className="return-link-button"
              disabled={busy}
              onClick={() => void download()}
              type="button"
            >
              Baixar imagem
            </button>
          </div>
        </>
      )}
    </section>
  );
}
