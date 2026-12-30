// @vitest-environment jsdom
/**
 * Documentos legais. 2026-12-25: os Termos mostravam "0.1-draft" e
 * "2026-08-14" para quem estava criando a conta. 2026-12-30: entrou a seção da
 * fidelidade, que a cliente abre pelo rodapé da página dela.
 */
import { readFileSync } from "node:fs";

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";

import PrivacyPolicyPage from "@/app/politica-de-privacidade/page";
import TermsPage from "@/app/termos-de-uso/page";

import { expectNoA11yViolations } from "./support/a11y";

afterEach(cleanup);

describe.each([
  ["Termos", TermsPage],
  ["Privacidade", PrivacyPolicyPage],
])("%s", (_name, Page) => {
  test("versão e datas saem em português, sem termo interno", async () => {
    const { container } = render(<Page />);
    expect(container.textContent).not.toMatch(/draft|\d{4}-\d{2}-\d{2}/);
    expect(
      screen.getAllByText(/\d{1,2} de \p{L}+ de \d{4}/u).length,
    ).toBeGreaterThan(0);
    await expectNoA11yViolations(container);
  });

  // Uma seção nova no meio empurra as outras: número repetido ou pulado faz a
  // referência "seção 15" apontar para o assunto errado.
  test("as seções são numeradas em ordem, sem âncora repetida", () => {
    const { container } = render(<Page />);
    const sections = [...container.querySelectorAll("section.legal-section")];
    expect(
      sections.map((item) =>
        Number(/^\d+/u.exec(item.querySelector("h2")?.textContent ?? "")?.[0]),
      ),
    ).toEqual(sections.map((_item, index) => index + 1));
    expect(new Set(sections.map((item) => item.id)).size).toBe(sections.length);
    expect(container.querySelector("#fidelidade")).not.toBeNull();
  });
});

test("cada 'seção N' da Privacidade leva ao assunto que ela promete", () => {
  const { container } = render(<PrivacyPolicyPage />);
  const heading = (number: number) =>
    [...container.querySelectorAll("h2")].find((item) =>
      item.textContent?.startsWith(`${number}. `),
    )?.textContent;
  const cited = [...(container.textContent ?? "").matchAll(/seção (\d+)/gu)];
  expect(cited.map((match) => heading(Number(match[1])))).toEqual([
    "9. IA, hospedagem, analytics e suporte",
    "15. Como exercer seus direitos",
  ]);
});

test("a página da cliente e o convite levam à seção escrita para ela", () => {
  for (const file of [
    "src/features/customer-area/CustomerAreaScreen.tsx",
    "src/features/referral/ReferralInviteScreen.tsx",
  ]) {
    expect(readFileSync(file, "utf8")).toContain(
      'href="/politica-de-privacidade#fidelidade"',
    );
  }
});
