import type { Metadata } from "next";

import { ActionsScreen } from "@/features/actions/ActionsScreen";

export const metadata: Metadata = { title: "Registro" };

export default function Page() {
  return <ActionsScreen />;
}
