import type { CustomerArea } from "@/data";

type Visit = CustomerArea["upcoming"][number];

/** O que a página mostra no lugar de um serviço discreto. */
const HIDDEN_SERVICE = "Atendimento";

function formatDate(
  date: string,
  options: Intl.DateTimeFormatOptions,
): string {
  // Meio-dia UTC: o dia não muda de fuso para fuso.
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "UTC",
    ...options,
  }).format(new Date(`${date}T12:00:00Z`));
}

/** "sexta, 15/01". */
export function visitDay(date: string): string {
  const weekday = formatDate(date, { weekday: "long" }).replace("-feira", "");
  return `${weekday}, ${formatDate(date, { day: "2-digit", month: "2-digit" })}`;
}

/** "17h30", "17h". */
export function visitTime(time: string): string {
  const [hour, minute] = time.split(":");
  return `${Number(hour)}h${minute === "00" ? "" : minute}`;
}

/** "20/12/2027": os prazos passam de um ano para o outro. */
export function fullDate(date: string): string {
  return formatDate(date, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function servicesLabel(visit: Visit): string {
  return visit.services.join(" + ");
}

function greeting(businessName: string): string {
  return businessName ? `Oi, ${businessName}!` : "Oi!";
}

/** Serviço que a página esconde também não entra na mensagem. */
function namedServices(visit: Visit): string | null {
  const named = visit.services.filter((service) => service !== HIDDEN_SERVICE);
  return named.length > 0 ? named.join(" + ") : null;
}

export function bookMessage(businessName: string, visit?: Visit): string {
  const services = visit ? namedServices(visit) : null;
  const what = services ? `marcar ${services} de novo` : "marcar um horário";
  const person = visit?.person ? ` para ${visit.person}` : "";
  return `${greeting(businessName)} Quero ${what}${person}.`;
}

/** "Preciso remarcar meu horário de sexta, 15/01, às 17h30 (Manutenção)." */
export function changeMessage(
  businessName: string,
  action: "cancelar" | "remarcar",
  visit: Visit,
): string {
  const whose = visit.person ? `o horário de ${visit.person} de` : "meu horário de";
  const services = namedServices(visit);
  return `${greeting(businessName)} Preciso ${action} ${whose} ${visitDay(visit.date)}, às ${visitTime(visit.time)}${services ? ` (${services})` : ""}.`;
}

export function leaveMessage(businessName: string, hasCard = true): string {
  return `${greeting(businessName)} Não quero mais participar ${hasCard ? "do cartão fidelidade" : "da fidelidade"}.`;
}

export function whatsappUrl(number: string, message: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
