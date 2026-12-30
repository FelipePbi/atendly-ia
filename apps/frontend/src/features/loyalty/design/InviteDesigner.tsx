"use client";

import clsx from "clsx";

import {
  INVITE_PICTURES,
  type InviteDesign,
  type LoyaltyAppearance,
  type ReferralInvitePage,
} from "@/data";
import { ReferralInviteView } from "@/features/referral/ReferralInviteView";
import { getProductServices } from "@/shared/runtime/ProductRuntime";

import { ImageField } from "../BusinessLogo";
import { prepareCover } from "../prepareLogo";
import { ChoiceTiles } from "./ChoiceTiles";

const PICTURE_LABELS: Record<InviteDesign["picture"], string> = {
  art: "Imagem do cartão",
  cover: "Foto de capa",
  logo: "Logo",
  own: "Outra foto",
  theme: "Do modelo",
};

/** A imagem de cada opção; nula quando ela ainda não tem. */
function pictures(
  appearance: LoyaltyAppearance,
  logo: string | null,
): Record<InviteDesign["picture"], string | null> {
  return {
    art: appearance.art,
    cover: appearance.cover,
    logo,
    own: appearance.invitePhoto,
    theme: `/loyalty/page-${appearance.page.theme}.webp`,
  };
}

/** O convite que a amiga recebe (D-262). Modelo e cor são os da página. */
export function InviteDesigner({
  appearance,
  businessLogo,
  onChange,
  onPhoto,
}: {
  appearance: LoyaltyAppearance;
  businessLogo: string | null;
  onChange: (values: Partial<InviteDesign>) => void;
  onPhoto: (photo: string | null) => void;
}) {
  const { invite, invitePhoto } = appearance;
  const images = pictures(appearance, businessLogo);
  return (
    <div className="studio-panel">
      <ChoiceTiles
        label="Imagem do presente"
        labels={PICTURE_LABELS}
        onChange={(picture) => onChange({ picture })}
        options={INVITE_PICTURES.filter((picture) => images[picture])}
        render={(picture) => (
          <span
            className="studio-picture"
            style={{
              backgroundImage: `url(${images[picture]})`,
              backgroundSize:
                picture === "logo" || picture === "art" ? "contain" : "cover",
            }}
          />
        )}
        size="small"
        value={invite.picture}
      />
      <ImageField
        help="Só para a página do presente: um trabalho seu, o espaço ou outra arte. Se aparecer uma cliente, peça a autorização dela."
        image={invitePhoto}
        name="Foto do presente"
        onRemove={async () => {
          await getProductServices().loyalty.removeInvitePhoto();
          onPhoto(null);
          if (invite.picture === "own") onChange({ picture: "theme" });
        }}
        onSend={async (file) => {
          const saved = await getProductServices().loyalty.saveInvitePhoto(
            await prepareCover(file),
          );
          onPhoto(saved.invitePhoto);
          onChange({ picture: "own" });
        }}
      >
        {invitePhoto && (
          // eslint-disable-next-line @next/next/no-img-element -- vem dentro da resposta, sem endereço para otimizar.
          <img alt="" className="studio-cover" src={invitePhoto} />
        )}
      </ImageField>
      <label className={clsx("loyalty-option", invite.showName && "is-checked")}>
        <input
          checked={invite.showName}
          onChange={(event) => onChange({ showName: event.target.checked })}
          type="checkbox"
        />
        <span>Mostrar o nome do negócio no topo</span>
      </label>
      <p className="return-settings-help">
        O modelo e a cor são os mesmos da área da cliente. A imagem e o nome
        também aparecem na prévia do link no WhatsApp.
      </p>
    </div>
  );
}

/** O convite dentro de um celular. */
export function InvitePreview({
  appearance,
  businessLogo,
  businessName,
}: {
  appearance: LoyaltyAppearance;
  businessLogo: string | null;
  businessName: string;
}) {
  const { picture, showName } = appearance.invite;
  const image =
    picture === "theme" ? null : pictures(appearance, businessLogo)[picture];
  const invite: ReferralInvitePage = {
    businessLogo,
    businessName,
    offer: "Um mimo",
    page: appearance.page,
    picture: image
      ? {
          fit: picture === "logo" || picture === "art" ? "contain" : "cover",
          image,
        }
      : null,
    shareCode: "ANA4821",
    showName,
    whatsappNumber: "5500000000000",
  };
  return (
    <div className="studio-phone-wrap">
      <div className="studio-phone">
        <div
          aria-label="Prévia do presente"
          className="studio-phone-screen"
          data-area-frame=""
          key={appearance.page.theme}
          role="region"
          tabIndex={0}
        >
          <div inert>
            <ReferralInviteView code="" invite={invite} preview />
          </div>
        </div>
      </div>
    </div>
  );
}
