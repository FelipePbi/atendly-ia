export type IconName =
  | "alert"
  | "ban"
  | "check"
  | "chevron-left"
  | "chevron-right"
  | "external"
  | "eye"
  | "info"
  | "lock"
  | "logout"
  | "mail"
  | "moon"
  | "refresh"
  | "search"
  | "shield"
  | "spark"
  | "sun"
  | "user"
  | "users"
  | "x"
  | "nav-chart"
  | "nav-chat"
  | "nav-home"
  | "nav-list"
  | "nav-sliders"
  | "nav-user";

export function Icon({
  name,
  className,
}: {
  name: IconName;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className ? `icon ${className}` : "icon"}
    >
      <use href={`/icons/avenly-icons.svg#i-${name}`} />
    </svg>
  );
}
