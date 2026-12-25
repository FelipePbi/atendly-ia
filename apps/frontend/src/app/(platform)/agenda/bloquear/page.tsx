import { ProductAgendaScreen } from "@/features/agenda/ProductAgendaScreen";

type BlockSearchParams = Promise<{
  date?: string;
  time?: string;
  type?: string;
}>;

export default function BlockTimePage({
  searchParams,
}: {
  searchParams?: BlockSearchParams;
}) {
  // Montada sem a URL (renderização direta da página), abre no padrão.
  if (!searchParams) return <ProductAgendaScreen scenario="block-time" />;
  return <BlockTimeAt searchParams={searchParams} />;
}

/** Dia, hora e tipo vêm do servidor, como o `?dia=` da Agenda (`agenda/page.tsx`). */
async function BlockTimeAt({
  searchParams,
}: {
  searchParams: BlockSearchParams;
}) {
  return (
    <ProductAgendaScreen
      blockStart={await searchParams}
      scenario="block-time"
    />
  );
}
