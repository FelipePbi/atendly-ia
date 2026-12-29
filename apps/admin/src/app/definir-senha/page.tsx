import type { Metadata } from "next";

import { SetPasswordScreen } from "@/features/access/SetPasswordScreen";

export const metadata: Metadata = { title: "Criar senha" };

export default function SetPasswordPage() {
  return <SetPasswordScreen />;
}
