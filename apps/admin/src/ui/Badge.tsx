export type BadgeTone = "neutral" | "success" | "warning" | "danger";

const CLASS: Record<BadgeTone, string> = {
  neutral: "badge",
  success: "badge badge-success",
  warning: "badge badge-attention",
  danger: "badge badge-danger",
};

export function Badge({ label, tone }: { label: string; tone: BadgeTone }) {
  return (
    <span className={CLASS[tone]}>
      <span aria-hidden="true" className="badge-dot" />
      <span>{label}</span>
    </span>
  );
}
