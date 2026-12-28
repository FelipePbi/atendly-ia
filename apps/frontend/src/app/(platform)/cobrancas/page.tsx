import type { Metadata } from "next";

import { ChargesScreen } from "@/features/charges/ChargesScreen";

export const metadata: Metadata = { title: "Cobranças" };

export default function ChargesPage() {
  return <ChargesScreen />;
}
