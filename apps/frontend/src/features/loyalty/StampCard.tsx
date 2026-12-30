import clsx from "clsx";
import type { CSSProperties } from "react";

import { Icon } from "@/shared/icons/Icon";

import { BusinessLogoImage } from "./BusinessLogo";
import { businessInitials, cardInk } from "./loyaltyCopy";

/** O cartão como a cliente vê: nome, logo ou iniciais, cor e os selos. */
export function StampCard({
  businessName,
  className,
  color,
  logo,
  rewardName,
  stamps,
  stampsRequired,
}: {
  businessName: string;
  className?: string;
  color: string;
  logo?: string | null;
  rewardName: string;
  stamps: number;
  stampsRequired: number;
}) {
  return (
    <div
      className={clsx("stamp-card", className)}
      style={
        {
          "--card-color": color,
          "--card-ink": cardInk(color),
        } as CSSProperties
      }
    >
      <div className="stamp-card-head">
        <BusinessLogoImage logo={logo}>
          <span aria-hidden="true" className="stamp-card-mark">
            {businessInitials(businessName)}
          </span>
        </BusinessLogoImage>
        <strong>{businessName}</strong>
      </div>
      <div
        aria-label={`${stamps} de ${stampsRequired} selos`}
        className="stamp-card-grid"
        role="img"
      >
        {Array.from({ length: stampsRequired }, (_, index) => (
          <span
            className={clsx("stamp", index < stamps && "is-on")}
            key={index}
          >
            {index < stamps ? (
              <Icon name="check" />
            ) : index === stampsRequired - 1 ? (
              <Icon name="gift" />
            ) : (
              index + 1
            )}
          </span>
        ))}
      </div>
      <p className="stamp-card-reward">
        <span>
          {stamps} de {stampsRequired} selos
        </span>
        <strong>{rewardName}</strong>
      </p>
    </div>
  );
}
