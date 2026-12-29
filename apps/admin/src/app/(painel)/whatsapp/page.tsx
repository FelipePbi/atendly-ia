import type { Metadata } from "next";

import { WhatsappScreen } from "@/features/whatsapp/WhatsappScreen";

export const metadata: Metadata = { title: "WhatsApp" };

export default function Page() {
  return <WhatsappScreen />;
}
