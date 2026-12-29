const PATHS = [
  "M6 56L28 9L40.85 36.5",
  "M44.7 44.8L50 56",
  "M25.5 38L32 44.5L58 21",
];

export function BrandMark({
  className = "brand-mark",
}: {
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={6}
      viewBox="0 0 64 64"
    >
      {PATHS.map((path) => (
        <path d={path} key={path} />
      ))}
    </svg>
  );
}

/** O mesmo carregamento do app: o "A" que respira, no lugar do conteúdo. */
export function Loading({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="brand-loader-screen is-inline">
      <div role="status">
        <span className="brand-loader-mark">
          <BrandMark className="brand-loader" />
        </span>
        <span className="sr-only">{label}</span>
      </div>
    </div>
  );
}
