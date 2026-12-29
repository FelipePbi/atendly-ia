import type { Metadata } from "next";

import { FlagsScreen } from "@/features/flags/FlagsScreen";

export const metadata: Metadata = { title: "Funções" };

export default function Page() {
  return <FlagsScreen />;
}
