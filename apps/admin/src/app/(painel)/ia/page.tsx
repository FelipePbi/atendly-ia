import type { Metadata } from "next";

import { AiUsageScreen } from "@/features/ai/AiUsageScreen";

export const metadata: Metadata = { title: "Consumo da IA" };

export default function Page() {
  return <AiUsageScreen />;
}
