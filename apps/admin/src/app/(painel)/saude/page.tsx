import type { Metadata } from "next";

import { HealthScreen } from "@/features/health/HealthScreen";

export const metadata: Metadata = { title: "Saúde" };

export default function Page() {
  return <HealthScreen />;
}
