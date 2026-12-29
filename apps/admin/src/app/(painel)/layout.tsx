import { type ReactNode, Suspense } from "react";

import { Shell } from "@/ui/Shell";

export default function PanelLayout({ children }: { children: ReactNode }) {
  // O período mora no endereço, e lê-lo no navegador pede esta fronteira.
  return (
    <Suspense>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
