import type { AdminPeriod } from "@avenly-ia/public-api-contract";

const TIME_ZONE = "America/Sao_Paulo";
const integer = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("pt-BR", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export const formatCount = (value: number) => integer.format(value);
export const formatCompact = (value: number) =>
  value < 10_000 ? integer.format(value) : compact.format(value);

/** Custo de IA é fração de centavo: mostra mais casas quando o valor é pequeno. */
export function formatUsd(value: number): string {
  if (value > 0 && value < 0.0001) return "menos de US$ 0,0001";
  return usd(value, value !== 0 && Math.abs(value) < 0.1 ? 4 : 2);
}

/** No eixo do gráfico, sem zeros à direita: "US$ 0,05", não "US$ 0,0500". */
export const formatUsdAxis = (value: number) => usd(value, 2, 4);

function usd(value: number, minimum: number, maximum = minimum): string {
  return `US$ ${value.toLocaleString("pt-BR", {
    minimumFractionDigits: minimum,
    maximumFractionDigits: maximum,
  })}`;
}

export function formatPercent(value: number, digits = 1): string {
  return `${(value * 100).toLocaleString("pt-BR", { maximumFractionDigits: digits })}%`;
}

/** 99,99% não pode virar 100%: disponibilidade arredonda para baixo. */
export function formatUptime(value: number): string {
  return formatPercent(Math.floor(value * 10_000) / 10_000, 2);
}

export function formatBytes(value: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = value;
  let unit = 0;
  while (size >= 1_024 && unit < units.length - 1) {
    size /= 1_024;
    unit += 1;
  }
  return `${size.toLocaleString("pt-BR", { maximumFractionDigits: size < 10 ? 1 : 0 })} ${units[unit]}`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24)
    return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${days} d ${hours % 24} h` : `${days} d`;
}

export function formatMs(value: number): string {
  return value < 1_000
    ? `${value} ms`
    : `${(value / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`;
}

const dateTime = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: TIME_ZONE, ...options });
const full = dateTime({
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const day = dateTime({ day: "2-digit", month: "2-digit", year: "numeric" });
const clock = dateTime({
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export const formatDateTime = (iso: string) =>
  full.format(new Date(iso)).replace(",", " às");
export const formatDay = (iso: string) => day.format(new Date(iso));
export const formatClock = (iso: string) => clock.format(new Date(iso));

/** Hoje, no fuso da Avenly, como o campo de data espera. */
export function todayInput(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now);
}

export function formatAgo(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, (now - Date.parse(iso)) / 1_000);
  if (seconds < 60) return "agora";
  if (seconds < 3_600) return `há ${Math.floor(seconds / 60)} min`;
  if (seconds < 86_400) return `há ${Math.floor(seconds / 3_600)} h`;
  const days = Math.floor(seconds / 86_400);
  if (days < 30) return days === 1 ? "há 1 dia" : `há ${days} dias`;
  return `em ${formatDay(iso)}`;
}

const MONTHS = "jan fev mar abr mai jun jul ago set out nov dez".split(" ");

/** Rótulo do ponto do gráfico. A chave já vem no fuso da Avenly. */
export function bucketLabel(
  key: string,
  bucket: AdminPeriod["bucket"],
  long = false,
): string {
  const [year, month, rest = ""] = key.split("-");
  if (bucket === "month") {
    const name = MONTHS[Number(month) - 1];
    return long ? `${name} de ${year}` : name;
  }
  const [date, hour] = rest.split("T");
  if (bucket === "day") return `${date}/${month}`;
  const time = `${Number(hour.slice(0, 2))}h`;
  return long ? `${date}/${month}, ${time}` : time;
}

export function plural(value: number, one: string, many: string): string {
  return `${formatCount(value)} ${value === 1 ? one : many}`;
}
