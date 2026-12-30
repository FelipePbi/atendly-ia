import { Icon } from "@/shared/icons/Icon";

/** Sol de dia, lua de noite (D-271). Tocar troca a versão da página. */
export function SkyButton({
  night,
  onToggle,
}: {
  night: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      aria-label={night ? "Mudar para a versão clara" : "Mudar para a versão escura"}
      className="area-gear area-sky"
      data-night={night}
      onClick={onToggle}
      type="button"
    >
      <span>
        <Icon name="sun" />
        <Icon name="moon" />
      </span>
    </button>
  );
}
