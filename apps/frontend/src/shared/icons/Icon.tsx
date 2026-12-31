import type { SVGProps } from "react";

export type IconName =
  | "alert"
  | "ban"
  | "bell"
  | "briefcase"
  | "calendar"
  | "camera"
  | "check"
  | "chevron-down"
  | "chevron-left"
  | "chevron-right"
  | "clock"
  | "dots"
  | "external"
  | "eye"
  | "gift"
  | "help"
  | "home"
  | "import"
  | "inbox"
  | "info"
  | "link"
  | "lock"
  | "mail"
  | "logout"
  | "map-pin"
  | "monitor"
  | "moon"
  | "more"
  | "palette"
  | "phone"
  | "pin"
  | "plus"
  | "refresh"
  | "search"
  | "settings"
  | "shield"
  | "spark"
  | "sun"
  | "user"
  | "users"
  | "x"
  | "chat"
  | "nav-calendar"
  | "nav-chart"
  | "nav-chat"
  | "nav-home"
  | "nav-list"
  | "nav-more"
  | "nav-return"
  | "nav-sliders"
  | "nav-user"
  | "nav-wallet";

type IconProps = SVGProps<SVGSVGElement> & { name: IconName; label?: string };

export function Icon({ name, label, className, ...props }: IconProps) {
  return (
    <svg
      aria-hidden={label ? undefined : true}
      aria-label={label}
      data-icon={name}
      className={className ? `icon ${className}` : "icon"}
      role={label ? "img" : undefined}
      {...props}
    >
      <use href={`/icons/avenly-icons.svg#i-${name}`} />
    </svg>
  );
}
