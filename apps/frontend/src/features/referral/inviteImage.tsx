import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { DEFAULT_APPEARANCE, type ReferralInvitePage } from "@/data";
import { areaColors } from "@/features/customer-area/areaPalette";
import { fitLines } from "@/features/loyalty/design/fitLines";

/**
 * A imagem que o WhatsApp mostra com o convite (D-262): nome do negócio, a
 * oferta, a foto e as cores da página dele. Sai em JPEG porque o WhatsApp
 * descarta imagem pesada.
 */
const SIZE = { height: 630, width: 1200 };
const TEXT_WIDTH = 610;
const CLEAR = { alpha: 0, b: 0, g: 0, r: 0 };
const PHOTO = { height: 630, width: 470 };

const file = (path: string) => readFile(join(process.cwd(), "public", path));

/** Só existe onde o `next` o instala; sem ele, a prévia sai sem a foto. */
const loadSharp = () =>
  import("sharp").then(
    (module) => module.default,
    () => null,
  );

function block(
  text: string,
  { cap, comfort, most }: { cap: number; comfort: number; most: number },
) {
  const { lines, width } = fitLines(text, { comfort, most });
  return { lines, size: Math.floor(Math.min(cap, TEXT_WIDTH / width)) };
}

export async function inviteImage(
  invite: ReferralInvitePage | null,
): Promise<{ body: ArrayBuffer; type: string }> {
  const page = invite?.page ?? DEFAULT_APPEARANCE.page;
  const colors = areaColors(page);
  const vivid = page.theme === "vivid";
  const paper = vivid ? colors.accent : colors.paper;
  const ink = vivid ? colors.onAccent : colors.ink;
  const accent = vivid ? colors.onAccent : colors.accent;
  const sharp = await loadSharp();
  const own = invite?.picture ?? null;
  const shownName = invite?.showName ? invite.businessName.trim() : "";
  const [display, body, photo] = await Promise.all([
    file("fonts/literata/literata-latin-500-normal.ttf"),
    file("fonts/hanken-grotesk/hanken-grotesk-latin-600-normal.ttf"),
    sharp
      ? (own
          ? Promise.resolve(
              Buffer.from(own.image.slice(own.image.indexOf(",") + 1), "base64"),
            )
          : file(`loyalty/page-${page.theme}.webp`)
        )
          .then((source) => {
            const picture = sharp(source);
            if (!own) {
              picture.resize({ ...PHOTO, fit: "cover" }).tint(page.color);
            } else if (own.fit === "cover") {
              picture.resize({ ...PHOTO, fit: "cover" });
            } else {
              // Logo inteira, com respiro, sobre o papel da página.
              picture
                .resize({
                  background: CLEAR,
                  fit: "contain",
                  height: 330,
                  width: 330,
                })
                .extend({
                  background: CLEAR,
                  bottom: 150,
                  left: 70,
                  right: 70,
                  top: 150,
                })
                .flatten({ background: colors.surface });
            }
            return picture.jpeg({ quality: 86 }).toBuffer();
          })
          .then((jpeg) => `data:image/jpeg;base64,${jpeg.toString("base64")}`)
          .catch(() => null)
      : null,
  ]);
  const name = block(shownName || "Um convite para você", {
    cap: 78,
    comfort: 13,
    most: 3,
  });
  const offer = invite
    ? block(invite.offer, { cap: 50, comfort: 17, most: 2 })
    : null;

  const image = new ImageResponse(
    (
      <div
        style={{
          background: paper,
          color: ink,
          display: "flex",
          fontFamily: "Hanken Grotesk",
          height: "100%",
          width: "100%",
        }}
      >
        <div
          style={{
            display: "flex",
            flex: 1,
            flexDirection: "column",
            justifyContent: "center",
            paddingLeft: 64,
          }}
        >
          <div style={{ color: accent, display: "flex", fontSize: 30 }}>
            Você ganhou um presente
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontFamily: "Literata",
              fontSize: name.size,
              letterSpacing: "-0.02em",
              lineHeight: 1.08,
              marginTop: 14,
            }}
          >
            {name.lines.map((line) => (
              <div key={line} style={{ display: "flex" }}>
                {line}
              </div>
            ))}
          </div>
          {offer && (
            <div
              style={{
                alignItems: "flex-start",
                borderTop: `3px solid ${accent}`,
                display: "flex",
                flexDirection: "column",
                marginTop: 34,
                paddingTop: 26,
                width: TEXT_WIDTH,
              }}
            >
              <div
                style={{
                  color: accent,
                  display: "flex",
                  flexDirection: "column",
                  fontFamily: "Literata",
                  fontSize: offer.size,
                  lineHeight: 1.12,
                }}
              >
                {offer.lines.map((line) => (
                  <div key={line} style={{ display: "flex" }}>
                    {line}
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", fontSize: 28, marginTop: 10 }}>
                na sua primeira visita
              </div>
            </div>
          )}
        </div>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- desenho da imagem, e não da página.
          <img
            alt=""
            src={photo}
            style={{ ...PHOTO, borderTopLeftRadius: 235, objectFit: "cover" }}
          />
        ) : (
          <div
            style={{
              ...PHOTO,
              background: colors.wash,
              borderTopLeftRadius: 235,
              display: "flex",
            }}
          />
        )}
      </div>
    ),
    {
      ...SIZE,
      fonts: [
        { data: display, name: "Literata", weight: 500 },
        { data: body, name: "Hanken Grotesk", weight: 600 },
      ],
    },
  );
  const png = await image.arrayBuffer();
  if (!sharp) return { body: png, type: "image/png" };
  const jpeg = await sharp(Buffer.from(png)).jpeg({ quality: 84 }).toBuffer();
  return { body: new Uint8Array(jpeg).buffer, type: "image/jpeg" };
}
