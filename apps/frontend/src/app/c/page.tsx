import type { Metadata } from "next";

import { CustomerAreaScreen } from "@/features/customer-area/CustomerAreaScreen";

/**
 * Área da cliente (D-247): fora da casca do app e fora de busca. O código do
 * link vem depois do `#`, então esta página é a mesma para todas e o servidor
 * nunca vê de quem ela é.
 */
export const metadata: Metadata = {
  title: "Sua área",
  description: "Seus horários e seu cartão fidelidade.",
  referrer: "no-referrer",
  robots: { follow: false, index: false },
};

export default function CustomerAreaPage() {
  return <CustomerAreaScreen />;
}
