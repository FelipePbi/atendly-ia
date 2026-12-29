import type { ReactNode } from "react";

import { BrandMark } from "@/ui/Brand";

/** A entrada do app, sem a conversa de demonstração. */
export function AccessLayout({
  children,
  subtitle,
  title,
}: {
  children: ReactNode;
  subtitle: string;
  title: string;
}) {
  return (
    <main className="entry-shell adm-access">
      <aside aria-label="Avenly" className="entry-panel">
        <span className="brand">
          <BrandMark />
          <span>Avenly</span>
        </span>
        <div className="entry-copy">
          <span className="entry-badge">Administração</span>
          <h2 className="entry-tagline">A plataforma inteira em um lugar.</h2>
          <p className="entry-support">
            Usuários, consumo da IA e saúde dos serviços, ao vivo.
          </p>
        </div>
      </aside>
      <section className="entry-main">
        <div className="auth-card">
          <header className="auth-heading">
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </header>
          {children}
        </div>
      </section>
    </main>
  );
}
