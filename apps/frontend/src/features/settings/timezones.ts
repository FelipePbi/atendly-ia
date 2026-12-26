/** Os fusos do Brasil; um negócio gravado com outro aparece pelo nome dele. */
const BRAZILIAN_TIMEZONES = [
  { label: "Brasília (GMT−3)", value: "America/Sao_Paulo" },
  { label: "Manaus (GMT−4)", value: "America/Manaus" },
  { label: "Rio Branco (GMT−5)", value: "America/Rio_Branco" },
  { label: "Fernando de Noronha (GMT−2)", value: "America/Noronha" },
];

/**
 * As opções do campo, sempre com o fuso gravado entre elas: sem ele, um negócio
 * em Cuiabá aparecia como "Brasília" (revisão de 2026-12-25).
 */
export function timezoneOptions(
  current: string,
): Array<{ label: string; value: string }> {
  if (BRAZILIAN_TIMEZONES.some((option) => option.value === current))
    return BRAZILIAN_TIMEZONES;
  const city = current.replace(/^.*\//u, "").replace(/_/gu, " ");
  const minutes = offsetMinutes(current);
  const offset =
    minutes === null
      ? ""
      : ` (GMT${minutes < 0 ? "−" : "+"}${clock(Math.abs(minutes))})`;
  return [{ label: `${city}${offset}`, value: current }, ...BRAZILIAN_TIMEZONES];
}

/**
 * O que muda na agenda ao trocar de fuso: o instante marcado não muda (D-046),
 * então a hora mostrada anda.
 */
export function timezoneChangeEffect(from: string, to: string): string {
  const before = offsetMinutes(from);
  const after = offsetMinutes(to);
  if (before === null || after === null)
    return "Os atendimentos já marcados vão aparecer no horário do novo fuso.";
  const diff = after - before;
  if (diff === 0)
    return "Os dois fusos têm a mesma hora: seus atendimentos continuam nos mesmos horários.";
  const hours = Math.abs(diff) / 60;
  const amount = `${hours.toLocaleString("pt-BR")} hora${hours > 1 ? "s" : ""}`;
  return `Os atendimentos já marcados vão aparecer ${amount} mais ${diff < 0 ? "cedo" : "tarde"}: o das 14:00 passa a ser às ${clock(14 * 60 + diff, true)}. Seus dias e horários de atendimento continuam os mesmos.`;
}

/** Diferença para o UTC agora, em minutos; `null` se o fuso não existir. */
function offsetMinutes(timeZone: string): number | null {
  try {
    const name = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "shortOffset",
    })
      .formatToParts(new Date())
      .find((part) => part.type === "timeZoneName")?.value;
    const match = /^GMT(?:([+-])(\d{1,2})(?::(\d{2}))?)?$/u.exec(name ?? "");
    if (!match) return null;
    const minutes = Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
    return match[1] === "-" ? -minutes : minutes;
  } catch {
    return null;
  }
}

function clock(minutes: number, full = false): string {
  const rest = minutes % 60;
  const hour = String(Math.floor(minutes / 60));
  return full || rest ? `${hour}:${String(rest).padStart(2, "0")}` : hour;
}
