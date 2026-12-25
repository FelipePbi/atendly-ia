// @vitest-environment jsdom
/**
 * Revisão da criação de conta, 2026-12-25: os Termos mostravam "0.1-draft" e
 * "2026-08-14" para quem estava criando a conta.
 */
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import TermsPage from "@/app/termos-de-uso/page";

test("versão e datas saem em português, sem termo interno", () => {
  const { container } = render(<TermsPage />);
  expect(container.textContent).not.toMatch(/draft|\d{4}-\d{2}-\d{2}/);
  expect(
    screen.getAllByText(/\d{1,2} de \p{L}+ de \d{4}/u).length,
  ).toBeGreaterThan(0);
});
