import { ProductCustomersScreen } from "@/features/customers/ProductCustomersScreen";
export default async function NewCustomerPage({
  searchParams,
}: {
  searchParams: Promise<{ nome?: string; telefone?: string }>;
}) {
  const { nome, telefone } = await searchParams;
  return (
    <ProductCustomersScreen
      initialName={nome}
      initialPhone={telefone}
      scenario="new"
    />
  );
}
