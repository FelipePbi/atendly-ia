import type { Metadata } from "next";

import { UserScreen } from "@/features/users/UserScreen";

export const metadata: Metadata = { title: "Usuário" };

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <UserScreen id={(await params).id} />;
}
