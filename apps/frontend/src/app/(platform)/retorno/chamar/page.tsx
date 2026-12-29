import type { Metadata } from "next";

import { ReturnCallOneScreen } from "@/features/customer-return/ReturnCallOneScreen";
import { ReturnCallScreen } from "@/features/customer-return/ReturnCallScreen";

export const metadata: Metadata = { title: "Chamar clientes" };

export default async function ReturnCallPage({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string }>;
}) {
  const { cliente } = await searchParams;
  return cliente ? (
    <ReturnCallOneScreen customerId={cliente} key={cliente} />
  ) : (
    <ReturnCallScreen />
  );
}
