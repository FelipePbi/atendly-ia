"use client";

import { type PointerEvent, useEffect, useRef, useState } from "react";

import { Icon } from "@/shared/icons/Icon";

/** O recorte guardado: serve às telas em pé e ao story. */
const WIDTH = 1080;
const HEIGHT = 1350;
const MAX_ZOOM = 4;
const STEP = 0.04;

interface View {
  /** Centro da foto, em partes da moldura. */
  x: number;
  y: number;
  zoom: number;
}

/**
 * Enquadrar a foto (D-274): arrastar, aproximar com dois dedos ou pela barra, e
 * também pelo teclado. A foto sempre cobre a moldura inteira.
 */
export function PhotoFramer({
  file,
  hint,
  onCancel,
  onDone,
}: {
  file: File;
  hint: string;
  onCancel: () => void;
  onDone: (photo: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<View>({ x: 0.5, y: 0.5, zoom: 1 });
  const fingers = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => {
    let gone = false;
    const url = URL.createObjectURL(file);
    const next = new Image();
    next.src = url;
    next
      .decode()
      .then(() => {
        if (gone) return;
        setFailed(false);
        setImage(next);
        // O rosto costuma estar no alto da foto em pé.
        setView(hold(next, { x: 0.5, y: 1, zoom: 1 }));
      })
      .catch(() => {
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!image || !context) return;
    paint(context, image, view);
  }, [image, view]);

  const move = (change: (now: View) => View) => {
    if (image) setView((now) => hold(image, change(now)));
  };

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const before = fingers.current.get(event.pointerId);
    if (!before) return;
    const box = event.currentTarget.getBoundingClientRect();
    const now = { x: event.clientX, y: event.clientY };
    const [other] = [...fingers.current]
      .filter(([id]) => id !== event.pointerId)
      .map(([, place]) => place);
    fingers.current.set(event.pointerId, now);
    const share = other ? 0.5 : 1;
    const pinch = other
      ? Math.hypot(now.x - other.x, now.y - other.y) /
        Math.max(1, Math.hypot(before.x - other.x, before.y - other.y))
      : 1;
    move((old) => ({
      x: old.x + ((now.x - before.x) / box.width) * share,
      y: old.y + ((now.y - before.y) / box.height) * share,
      zoom: old.zoom * pinch,
    }));
  }
  const lift = (event: PointerEvent<HTMLCanvasElement>) =>
    fingers.current.delete(event.pointerId);

  function done() {
    if (!canvas.current) return;
    onDone(canvas.current.toDataURL("image/jpeg", 0.84));
  }

  return (
    <div className="recap-framer">
      <h2>Ajuste a sua foto</h2>
      <p>{hint} Arraste para mover e use dois dedos para aproximar.</p>
      <div className="recap-frame">
        <canvas
          aria-label="Sua foto na moldura. Use as setas para mover."
          height={HEIGHT}
          onKeyDown={(event) => {
            const [dx, dy] =
              {
                ArrowDown: [0, STEP],
                ArrowLeft: [-STEP, 0],
                ArrowRight: [STEP, 0],
                ArrowUp: [0, -STEP],
              }[event.key] ?? [];
            if (dx === undefined || dy === undefined) return;
            event.preventDefault();
            move((now) => ({ ...now, x: now.x + dx, y: now.y + dy }));
          }}
          onPointerCancel={lift}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture?.(event.pointerId);
            fingers.current.set(event.pointerId, {
              x: event.clientX,
              y: event.clientY,
            });
          }}
          onPointerMove={onPointerMove}
          onPointerUp={lift}
          ref={canvas}
          role="application"
          tabIndex={0}
          width={WIDTH}
        />
        {image && <span aria-hidden="true">O texto fica aqui</span>}
      </div>
      {failed ? (
        <p role="alert">
          Não foi possível abrir esta foto. Tente outra, em JPG ou PNG.
        </p>
      ) : (
        <label className="recap-zoom">
          <span>Aproximar</span>
          <input
            max={MAX_ZOOM}
            min={1}
            onChange={(event) => {
              const zoom = Number(event.target.value);
              move((now) => ({ ...now, zoom }));
            }}
            step={0.01}
            type="range"
            value={view.zoom}
          />
        </label>
      )}
      <p className="recap-private">
        <Icon name="lock" />
        Sua foto fica só neste celular. Ninguém recebe, a não ser que você
        compartilhe.
      </p>
      <div className="recap-end">
        <button
          className="recap-btn"
          disabled={!image || failed}
          onClick={done}
          type="button"
        >
          Usar esta foto
        </button>
        <button className="recap-btn is-quiet" onClick={onCancel} type="button">
          Cancelar
        </button>
      </div>
    </div>
  );
}

/** Tamanho da foto na moldura, em partes dela. */
function sizeOf(image: HTMLImageElement, zoom: number) {
  const cover = Math.max(
    WIDTH / image.naturalWidth,
    HEIGHT / image.naturalHeight,
  );
  return {
    height: ((image.naturalHeight * cover) / HEIGHT) * zoom,
    width: ((image.naturalWidth * cover) / WIDTH) * zoom,
  };
}

/** Não deixa a borda da foto entrar na moldura. */
export function hold(image: HTMLImageElement, view: View): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom));
  const { height, width } = sizeOf(image, zoom);
  const between = (value: number, size: number) =>
    Math.min(size / 2, Math.max(1 - size / 2, value));
  return { x: between(view.x, width), y: between(view.y, height), zoom };
}

function paint(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  { x, y, zoom }: View,
) {
  const { height, width } = sizeOf(image, zoom);
  context.imageSmoothingQuality = "high";
  // PNG recortado não pode ficar preto no JPEG.
  context.fillStyle = "white";
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.drawImage(
    image,
    (x - width / 2) * WIDTH,
    (y - height / 2) * HEIGHT,
    width * WIDTH,
    height * HEIGHT,
  );
}
