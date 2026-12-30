import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

/**
 * Novo agendamento em três passos (D-258): com o serviço escolhido, segue para
 * o dia e o horário.
 */
export async function goToTimes(user: UserEvent) {
  await user.click(screen.getByRole("button", { name: "Escolher horário" }));
}

/** Cadastra um cliente novo no primeiro passo e segue para o serviço. */
export async function registerCustomer(
  user: UserEvent,
  name: string,
  phone?: string,
) {
  await user.type(await screen.findByLabelText("Nome do cliente"), name);
  await user.click(screen.getByRole("button", { name: `Cadastrar “${name}”` }));
  if (phone) await user.type(screen.getByLabelText("Telefone (opcional)"), phone);
  await user.click(screen.getByRole("button", { name: "Continuar" }));
}

/** Volta a um passo pelo topo: "Cliente", "Serviço" ou "Horário". */
export async function goToStep(user: UserEvent, step: string) {
  await user.click(
    within(screen.getByRole("list", { name: "Passos" })).getByRole("button", {
      name: new RegExp(`^${step}`),
    }),
  );
}

/** Digita um horário em "Outro horário". Aceita "14:30" ou "1430". */
export async function chooseManualTime(
  user: UserEvent,
  time: string,
  label = "Outro horário, fora dos oferecidos",
) {
  const field = screen.getByLabelText(label);
  await user.clear(field);
  await user.type(field, time.replace(":", ""));
}

const MONTH = new Intl.DateTimeFormat("pt-BR", { month: "long" });

function dayName(date: Date): RegExp {
  return new RegExp(
    `^[^,]+, ${date.getDate()} de ${MONTH.format(date)} de ${date.getFullYear()}`,
  );
}

/** O dia `date` na faixa de dias do formulário. */
export function queryDateCell(date: Date): HTMLElement | null {
  return within(screen.getByRole("region", { name: "Dia" })).queryByRole(
    "button",
    { name: dayName(date) },
  );
}

/** Escolhe `date` na faixa de dias (as próximas quatro semanas). */
export async function chooseDate(user: UserEvent, date: Date) {
  const cell = queryDateCell(date);
  if (!cell) throw new Error(`Dia fora da faixa: ${date.toDateString()}`);
  await user.click(cell);
}
