"use client";

import { useMemo, useState } from "react";

import { AREA_THEMES, type AreaDesign } from "@/data";
import {
  ChoiceTiles,
  ColorField,
} from "@/features/loyalty/design/ChoiceTiles";
import { Icon } from "@/shared/icons/Icon";
import { Dialog } from "@/shared/ui/Dialog";

import {
  AREA_COLORS,
  AREA_THEME_OPTIONS,
  areaStyle,
} from "./areaPalette";
import { PhotoField, type useCustomerPhoto } from "./CustomerPhoto";

const THEME_LABELS = Object.fromEntries(
  AREA_THEME_OPTIONS.map((option) => [option.value, option.label]),
) as Record<AreaDesign["theme"], string>;
const COLOR_NAMES = AREA_COLORS.map((color) => color.label);
const COLOR_LABELS = Object.fromEntries(COLOR_NAMES.map((name) => [name, name]));

const same = (left: AreaDesign, right: AreaDesign) =>
  left.theme === right.theme &&
  left.color.toLowerCase() === right.color.toLowerCase();

/**
 * A cliente deixa a página com a cara dela (D-265): modelo, cor e, se a
 * profissional permitir, a foto. Um botão pequeno no canto, para quem procura.
 * Enquanto ela escolhe, a página atrás já muda; só fica se ela salvar.
 */
export function AreaSettings({
  allowLook,
  businessPage,
  night,
  onPreview,
  onSave,
  page,
  photo,
}: {
  /** Falso quando a profissional quer o mesmo visual para todas (D-270). */
  allowLook: boolean;
  /** O que a profissional definiu. */
  businessPage: AreaDesign;
  /** Dia ou noite, quando a página tem os dois (D-271). */
  night?: boolean;
  onPreview: (page: AreaDesign | null) => void;
  /** `null` volta ao da profissional. */
  onSave: (page: AreaDesign | null) => Promise<void>;
  page: AreaDesign;
  photo: ReturnType<typeof useCustomerPhoto> | null;
}) {
  const [draft, setDraft] = useState<AreaDesign | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = draft ?? page;
  const style = useMemo(() => areaStyle({ ...shown, night }), [night, shown]);

  function change(values: Partial<AreaDesign>) {
    const next = { ...shown, ...values };
    setError(null);
    setDraft(next);
    onPreview(next);
  }
  function close() {
    if (busy) return;
    setDraft(null);
    onPreview(null);
  }
  async function save() {
    setBusy(true);
    setError(null);
    try {
      // Igual ao da profissional: segue acompanhando o que ela mudar depois.
      await onSave(same(shown, businessPage) ? null : shown);
      setDraft(null);
    } catch {
      setError("Não foi possível salvar. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  // Travado e sem foto para trocar, não há o que abrir.
  if (!allowLook && !photo?.shown) return null;
  return (
    <>
      <button
        aria-label="Personalizar esta página"
        className={allowLook ? "area-gear" : "area-gear is-beside"}
        onClick={() => {
          setError(null);
          setDraft(page);
        }}
        style={style}
        type="button"
      >
        <span>
          <Icon name="settings" />
        </span>
      </button>
      <Dialog
        className="area-settings-modal"
        onClose={close}
        open={draft !== null}
        style={style}
        title="Deixe com a sua cara"
      >
        <div className="area-settings">
          {allowLook && (<><p>
            Escolha o modelo e a cor desta página. Ela fica assim toda vez que
            você abrir, e o presente que você manda para as amigas vai igual.
          </p>
          <ChoiceTiles
            label="Modelo"
            labels={THEME_LABELS}
            onChange={(theme) => change({ theme })}
            options={AREA_THEMES}
            render={(theme) => (
              <span
                className="studio-page"
                data-theme-area={theme}
                style={areaStyle({ color: shown.color, theme })}
              >
                <span
                  className="area-window is-toned"
                  style={{ backgroundImage: `url(/loyalty/page-${theme}.webp)` }}
                />
                <b>Oi!</b>
              </span>
            )}
            size="page"
            value={shown.theme}
          />
          <ChoiceTiles
            label="Cor"
            labels={COLOR_LABELS}
            onChange={(name) => {
              const color = AREA_COLORS.find((item) => item.label === name);
              if (color) change({ color: color.hex });
            }}
            options={COLOR_NAMES}
            render={(name) => (
              <span
                className="studio-duo"
                style={{
                  background: AREA_COLORS.find((item) => item.label === name)
                    ?.hex,
                }}
              />
            )}
            size="small"
            value={
              AREA_COLORS.find(
                (color) => color.hex === shown.color.toLowerCase(),
              )?.label ?? null
            }
          />
          <ColorField
            label="Outra cor"
            onChange={(color) => change({ color })}
            value={shown.color}
          /></>)}
          {photo?.shown && (
            <PhotoField choose={photo.choose} shown={photo.shown} />
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {allowLook && <div className="area-settings-save">
            <button
              className="area-btn"
              disabled={busy || same(shown, page)}
              onClick={() => void save()}
              type="button"
            >
              {busy ? "Salvando..." : "Salvar"}
            </button>
            {!same(shown, businessPage) && (
              <button
                className="area-link"
                disabled={busy}
                onClick={() => change(businessPage)}
                type="button"
              >
                Voltar ao visual original
              </button>
            )}
          </div>}
        </div>
      </Dialog>
    </>
  );
}
