"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";

import {
  type Appointment,
  type AvailabilitySlot,
  type CalendarState,
  type CreateAppointmentInput,
  type Customer,
  type CustomerList,
  type SeriesOccurrencePreview,
  type Service,
  type ServiceDurationInput,
  type ServiceList,
} from "@/data";
import { CustomerChargeNotice } from "@/features/charges/CustomerCharges";
import { Icon } from "@/shared/icons/Icon";
import { prefersReducedMotion } from "@/shared/motion/reducedMotion";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { swatchProps } from "@/shared/serviceColor";
import { Button } from "@/shared/ui/Button";
import { CurrencyInput } from "@/shared/ui/CurrencyInput";
import {
  capitalize,
  clockMinutes,
  daysFromToday,
  formatClock,
  MONTHS,
  parseClock,
  parseIsoDate,
  WEEKDAYS,
} from "@/shared/ui/pickers/dateTime";
import { TimeField } from "@/shared/ui/pickers/PickerFields";
import { showToast } from "@/shared/ui/toastBus";

import { appointmentHref, internalReturnTo } from "./agendaLinks";
import {
  forgetAgendaChanges,
  recalledCalendar,
  recalledCustomer,
  recalledCustomers,
  recalledServiceCatalog,
  rememberAppointment,
  rememberCustomers,
  rememberServiceCatalog,
} from "./agendaMemory";
import {
  AppointmentFlowShell,
  formatMoney,
  ReadOnlyState,
} from "./AppointmentFlowShell";
import { bookingError, useAttemptKey } from "./bookingRules";
import { occupyingEntries } from "./ConflictPanel";
import {
  holdLostMessage,
  isHoldLostError,
  isSlotConflictError,
  useHoldSession,
} from "./holdSession";
import { MoreServicesSheet } from "./MoreServicesSheet";
import {
  CustomerStep,
  durationLabel,
  isPhoneIncomplete,
  MOST_USED_SERVICES,
  personLabel,
  sameNameCustomers,
  servicesByUsage,
  weekdayShort,
} from "./NewAppointmentFields";
import {
  BookingFooter,
  type BookingStep,
  BookingSteps,
  DayStrip,
  SlotBoard,
  SlotBoardLoading,
} from "./NewAppointmentSteps";
import {
  addDays,
  type AgendaEntry,
  buildAgendaEntries,
  isoDate,
  parseDate,
  requestError,
  serviceColorMap,
} from "./occupancy";
import { OverlapNoteField } from "./OverlapNoteField";
import {
  DEFAULT_REPEAT_INTERVAL,
  releaseHolds,
  REPEAT_COUNT_DEFAULT,
  RepeatFields,
  RepeatReviewSheet,
} from "./RepeatReview";
import { ServiceDurationStepper } from "./ServiceDurationStepper";
import {
  type ConflictAvailability,
  SlotConflictNotice,
} from "./SlotConflictNotice";
import { holdNotice } from "./SlotPicker";

type AppointmentFormProps = {
  /** Pessoa escolhida de antemão (Goal075, vinda de `/clientes`). Continua trocável. */
  customerId?: string;
  /** Dia vindo de uma hora vazia da Semana (`?date=AAAA-MM-DD`). Continua trocável. */
  initialDate?: string;
  /** Hora tocada num espaço vazio (`?time=HH:MM`, D-236). Continua trocável. */
  initialTime?: string;
  /** "Repetir este atendimento" já ligado (o link antigo `/agenda/serie`, D-171). */
  initialRepeat?: boolean;
  /** `?voltar=`: de onde a pessoa veio (o perfil da cliente); só caminho interno. */
  returnTo?: string;
};

/**
 * Criação de atendimento (Goal016, apresentação do A6 no Goal083).
 *
 * Três regras do domínio mandam nesta tela, e nenhuma delas é invenção dela:
 * a pessoa é identificada por `customerId` — nunca por telefone, que o
 * Goal006 tirou do domínio e o Goal015 tirou do perfil; o horário escolhido é
 * reservado por um hold antes da criação, e a reserva perdida leva a
 * reescolher, não a um erro genérico; e sobrepor um intervalo ocupado é
 * decisão humana, com observação opcional.
 *
 * "Outro, sem cadastro" é o atendimento manual excepcional do Goal008: sem
 * serviço, com título e duração, e sem hold — o hold exige serviço.
 */
export function AppointmentForm({
  customerId,
  initialDate,
  initialRepeat = false,
  initialTime,
  returnTo,
}: AppointmentFormProps = {}) {
  const router = useRouter();
  const hold = useHoldSession();
  const attemptKey = useAttemptKey();
  // Vindo da Agenda, o calendário e as listas já estão na memória da aba
  // (D-167; a folha do "+ Novo" as pré-lê, D-168): a tela abre pronta, e a
  // leitura abaixo revalida no lugar.
  const [calendar, setCalendar] = useState<CalendarState | null>(
    recalledCalendar,
  );
  const [services, setServices] = useState<ServiceList | null>(
    recalledServiceCatalog,
  );
  const [customers, setCustomers] = useState<CustomerList | null>(
    recalledCustomers,
  );
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  // Duração ajustada só para este atendimento (D-207), por serviço; quem
  // não está aqui usa o padrão do catálogo. "Ajustar duração" abre a lista.
  const [durationOverrides, setDurationOverrides] = useState<
    Record<string, number>
  >({});
  const [durationsOpen, setDurationsOpen] = useState(false);
  // Serviços trazidos de "Ver outros serviços": ficam à vista dali em diante.
  const [promotedIds, setPromotedIds] = useState<string[]>([]);
  const [moreServicesOpen, setMoreServicesOpen] = useState(false);
  const serviceChipsRef = useRef<HTMLDivElement>(null);
  // Foco pedido por uma escolha, aplicado depois do commit que a mostra.
  const pendingFocusRef = useRef<(() => void) | null>(null);
  const [other, setOther] = useState(false);
  const [otherTitle, setOtherTitle] = useState("");
  const [otherDuration, setOtherDuration] = useState("");
  const [chosenCustomerId, setChosenCustomerId] = useState<string | null>(
    customerId ?? null,
  );
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  // Nome digitado assumido como cliente novo (saiu do campo ou "Cadastrar").
  const [nameCommitted, setNameCommitted] = useState(false);
  // Nome igual ao de quem já está cadastrada: só vira cadastro novo quando a
  // pessoa pede, com este nome exato (2026-12-25).
  const [duplicateName, setDuplicateName] = useState<string | null>(null);
  // Recorrência no próprio agendamento (D-171, pedido de 2026-10-12): a
  // revisão reserva um horário por ocorrência; as reservas vivas ficam fora
  // do render para serem liberadas ao sair da tela.
  const [repeat, setRepeat] = useState(initialRepeat);
  const [repeatCount, setRepeatCount] = useState(REPEAT_COUNT_DEFAULT);
  const [repeatInterval, setRepeatInterval] = useState<number | null>(null);
  const [seriesPreview, setSeriesPreview] = useState<
    SeriesOccurrencePreview[] | null
  >(null);
  const seriesHoldsRef = useRef<string[]>([]);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      void releaseHolds(seriesHoldsRef.current);
    };
  }, []);
  // O horário não vem junto: ele é escolhido entre os livres do serviço, e
  // escolher reserva (hold); só o dia é pré-preenchido.
  const [date, setDate] = useState(() =>
    initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate)
      ? initialDate
      : isoDate(new Date()),
  );
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  // Falha da consulta não é falta de vaga: a tela dizia "Nenhum horário
  // disponível" sem ter lido a agenda (revisão de 2026-12-25).
  const [slotsFailed, setSlotsFailed] = useState(false);
  // Relê os horários do mesmo dia: depois de uma recusa e em "Tentar novamente".
  const [slotsVersion, setSlotsVersion] = useState(0);
  const [startTime, setStartTime] = useState("");
  const [manualTime, setManualTime] = useState(
    initialTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(initialTime)
      ? initialTime
      : "",
  );
  const [showManual, setShowManual] = useState(false);
  const [searchingDay, setSearchingDay] = useState(false);
  // A hora tocada na Agenda: vale uma vez, quando os horários do serviço
  // chegam. Ocupada para a duração dele, a pessoa escolhe entre os livres.
  const wantedTimeRef = useRef(
    initialTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(initialTime)
      ? initialTime
      : null,
  );
  const [wantedTaken, setWantedTaken] = useState<string | null>(null);
  const chooseWantedRef = useRef<(time: string) => void>(() => undefined);
  const [comments, setComments] = useState("");
  const [showComments, setShowComments] = useState(false);
  /** Valor só deste atendimento (D-269); sem digitar, vale o do serviço. */
  const [valueCents, setValueCents] = useState<number | null | undefined>();
  const [showValue, setShowValue] = useState(false);
  // A cliente que o perfil deixou lembrada (o "Agendar" de Clientes): com
  // ela, a tela abre sem esperar a lista inteira de clientes, que segue
  // chegando por trás para a busca (2026-10-16).
  const [seedCustomer] = useState(() =>
    customerId ? recalledCustomer(customerId) : null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Pronto quando há calendário e serviços; a lista de clientes só segura a
  // tela quando a cliente pedida pela URL ainda não é conhecida.
  const loading =
    error === null &&
    (calendar === null ||
      services === null ||
      (Boolean(customerId) && seedCustomer === null && customers === null));
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [focusTimeRequest, setFocusTimeRequest] = useState(0);

  // "Escolher outro horário": o foco vai para o primeiro horário livre, ou
  // para o dia quando não há nenhum.
  useEffect(() => {
    if (focusTimeRequest === 0) return;
    const first = formRef.current?.querySelector<HTMLInputElement>(
      'input[name="start-time"]',
    );
    (first ?? titleRef.current)?.focus();
  }, [focusTimeRequest]);

  // Foco pedido por uma escolha (o serviço trazido da folha, o passo novo)
  // depois do commit que a mostra. A folha devolve o foco a quem a abriu na
  // limpeza dela, e este efeito roda depois.
  useEffect(() => {
    const focus = pendingFocusRef.current;
    if (!focus) return;
    pendingFocusRef.current = null;
    focus();
  });

  useEffect(() => {
    const controller = new AbortController();
    const fail = (caught: unknown) => {
      if (!controller.signal.aborted)
        setError(
          requestError(caught, "Não foi possível preparar o agendamento."),
        );
    };
    Promise.all([
      getProductServices().calendar.getCalendar(controller.signal),
      getProductServices().serviceCatalog.list(controller.signal),
    ])
      .then(([calendarResult, serviceResult]) => {
        setCalendar(calendarResult);
        setServices(serviceResult);
        rememberServiceCatalog(serviceResult);
      })
      .catch(fail);
    getProductServices()
      .customers.list({}, controller.signal)
      .then((customerResult) => {
        setCustomers(customerResult);
        rememberCustomers(customerResult);
      })
      .catch(fail);
    return () => controller.abort();
  }, []);

  // Dias em que o negócio não atende ficam esmaecidos na faixa de datas (A6).
  // Sem leitura das regras, ou sem regra alguma, nenhum dia é esmaecido.
  const [openWeekdays, setOpenWeekdays] = useState<Set<number> | null>(null);
  // O mesmo expediente diz ao aviso de recusa o motivo verdadeiro (2026-10-12).
  const [availabilitySettings, setAvailabilitySettings] =
    useState<ConflictAvailability | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const settingsService = getProductServices().settings;
    if (!settingsService || typeof settingsService.get !== "function") return;
    settingsService
      .get(controller.signal)
      .then((state) => {
        const rules = state.availability?.rules ?? [];
        setAvailabilitySettings(state.availability ?? null);
        setOpenWeekdays(
          rules.length === 0
            ? null
            : new Set(
                rules
                  .filter((rule) => rule.active)
                  .map((rule) => rule.dayOfWeek),
              ),
        );
      })
      .catch(() => {
        // Sem as regras a faixa fica sem esmaecer; isso não bloqueia o formulário.
      });
    return () => controller.abort();
  }, []);

  // A disponibilidade é consultada para o **conjunto** escolhido, não para o
  // primeiro serviço: é a duração somada que precisa caber no horário — com
  // a duração ajustada deste atendimento, quando houver (D-207).
  const serviceKey = serviceIds.join(",");
  const serviceDurations: ServiceDurationInput[] = serviceIds.flatMap((id) =>
    durationOverrides[id] === undefined
      ? []
      : [{ durationMinutes: durationOverrides[id], serviceId: id }],
  );
  const durationKey = serviceDurations
    .map((item) => `${item.serviceId}:${item.durationMinutes}`)
    .join(",");
  useEffect(() => {
    if (!serviceKey || !date || !calendar?.capabilities.createAppointments) {
      return;
    }
    const controller = new AbortController();
    getProductServices()
      .calendar.getAvailability(
        {
          serviceDurations: durationKey
            ? durationKey.split(",").map((pair) => {
                const [serviceId = "", minutes = "0"] = pair.split(":");
                return { durationMinutes: Number(minutes), serviceId };
              })
            : undefined,
          serviceIds: serviceKey.split(","),
          startDate: date,
          days: 1,
          maxSlots: 100,
        },
        controller.signal,
      )
      .then((result) => {
        const free = result.filter((slot) => slot.date === date);
        setSlots(free);
        setSlotsFailed(false);
        const wanted = wantedTimeRef.current;
        if (!wanted || controller.signal.aborted) return;
        const fits = free.some((slot) => slot.startTime === wanted);
        setWantedTaken(fits ? null : wanted);
        if (fits) chooseWantedRef.current(wanted);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSlotsFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setSlotsLoading(false);
      });
    return () => controller.abort();
  }, [calendar, date, durationKey, serviceKey, slotsVersion]);

  const colors = serviceColorMap(services?.items);
  const selectableServices = (services?.items ?? []).filter(
    (item) => item.active && item.durationMinutes !== null,
  );
  // Os 5 mais usados à vista e os demais em "Ver outros serviços" (D-170).
  // Quem foi escolhido na folha, ou está na seleção, fica entre os chips.
  const rankedServices = servicesByUsage(selectableServices);
  const mostUsed = rankedServices.slice(0, MOST_USED_SERVICES);
  const visibleServices = [
    ...mostUsed,
    ...[...promotedIds, ...serviceIds]
      .filter((id, index, ids) => ids.indexOf(id) === index)
      .map((id) => rankedServices.find((item) => item.id === id))
      .filter(
        (item): item is Service =>
          item !== undefined && !mostUsed.includes(item),
      ),
  ];
  const otherServices = rankedServices.filter(
    (item) => !visibleServices.includes(item),
  );
  const selectedServices = selectableServices.filter((item) =>
    serviceIds.includes(item.id),
  );
  const minutesFor = (item: Service) =>
    durationOverrides[item.id] ?? item.durationMinutes ?? 0;
  const servicesMinutes = selectedServices.reduce(
    (sum, item) => sum + minutesFor(item),
    0,
  );
  const adjustedCount = selectedServices.filter(
    (item) => minutesFor(item) !== item.durationMinutes,
  ).length;
  const durationsShown =
    !other &&
    selectedServices.length > 0 &&
    (durationsOpen || adjustedCount > 0);
  const otherMinutes = Number.parseInt(otherDuration, 10);
  const otherReady =
    otherTitle.trim().length > 0 &&
    Number.isInteger(otherMinutes) &&
    otherMinutes >= 1 &&
    otherMinutes <= 1440;
  const durationMinutes = other
    ? otherReady
      ? otherMinutes
      : 0
    : servicesMinutes;
  const total = agreementTotal(selectedServices);
  const selectedCustomer = chosenCustomerId
    ? (customers?.items.find((item) => item.id === chosenCustomerId) ??
      (seedCustomer?.id === chosenCustomerId ? seedCustomer : undefined))
    : undefined;
  // Telefone não identifica ninguém aqui: uma pessoa já cadastrada é agendada
  // pelo próprio ID, mesmo sem telefone nenhum no perfil.
  const newName = customerName.trim();
  const sameName = selectedCustomer
    ? []
    : sameNameCustomers(customers, newName);
  const newCustomerReady =
    newName.length > 0 && (sameName.length === 0 || duplicateName === newName);
  const phoneIncomplete = !selectedCustomer && isPhoneIncomplete(customerPhone);
  const identityReady = selectedCustomer
    ? true
    : newCustomerReady && !phoneIncomplete;
  const serviceReady = other ? otherReady : serviceIds.length > 0;
  const canSubmit =
    identityReady &&
    serviceReady &&
    Boolean(date) &&
    Boolean(startTime) &&
    !busy &&
    !conflict &&
    hold.phase !== "reserving" &&
    hold.phase !== "expired";
  // O intervalo do serviço (`recurrenceIntervalDays`) é a sugestão; sem
  // ele, toda semana. Escolher outro vale até a tela fechar.
  const suggestedInterval =
    selectedServices
      .map((item) => item.recurrenceIntervalDays)
      .find(
        (value): value is number => typeof value === "number" && value > 0,
      ) ?? null;
  const intervalDays =
    repeatInterval ?? suggestedInterval ?? DEFAULT_REPEAT_INTERVAL;
  const whoName = selectedCustomer ? personLabel(selectedCustomer) : newName;
  // No topo cabe pouco: o primeiro serviço e quantos mais.
  const stepService = other
    ? otherTitle.trim()
    : [
        selectedServices[0]?.name,
        selectedServices.length > 1 ? `+${selectedServices.length - 1}` : "",
      ]
        .filter(Boolean)
        .join(" ");
  // Dias sem atendimento ficam em cinza no calendário, mas continuam
  // clicáveis; sem regras lidas, nenhum dia é esmaecido.
  const closedWeekdays = openWeekdays
    ? [0, 1, 2, 3, 4, 5, 6].filter((day) => !openWeekdays.has(day))
    : undefined;
  // O expediente do dia escolhido: fora dele o tambor avisa, sem bloquear.
  const dayRules = (availabilitySettings?.rules ?? []).filter(
    (rule) => rule.active && rule.dayOfWeek === parseDate(date).getDay(),
  );
  const businessHours =
    dayRules.length > 0
      ? {
          end:
            dayRules
              .map((rule) => rule.endTime)
              .sort()
              .at(-1) ?? "",
          start: dayRules.map((rule) => rule.startTime).sort()[0] ?? "",
        }
      : null;

  // Três passos (D-258, pedido de 2026-12-30): Cliente, Serviço e Horário. Cada
  // um ocupa a tela inteira; o topo guarda o que já foi escolhido e volta com
  // um toque. O que vem preenchido (cliente do perfil) já começa adiante.
  const customerChosen = selectedCustomer
    ? true
    : nameCommitted && newCustomerReady && !phoneIncomplete;
  const reachable: BookingStep = !customerChosen ? 0 : !serviceReady ? 1 : 2;
  const [openedStep, setOpenedStep] = useState<BookingStep | null>(null);
  const [direction, setDirection] = useState<"back" | "forward" | null>(null);
  if (!loading && openedStep === null) setOpenedStep(customerChosen ? 1 : 0);
  const step = openedStep ?? 0;
  const [reducedMotion] = useState(prefersReducedMotion);
  const stepClass = clsx(
    "booking-body",
    direction && !reducedMotion && `motion-enter-${direction}`,
  );
  const titleRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const repeating = repeat && !other && Boolean(startTime);
  // "A partir de" e "sob consulta" não são preço fechado: o campo fica vazio.
  const standardCents =
    !other && total.type === "FIXED" && total.amount !== null
      ? Math.round(total.amount * 100)
      : null;
  const submitLabel = repeating
    ? `Revisar ${repeatCount} agendamentos`
    : "Criar agendamento";

  function goTo(next: BookingStep) {
    if (next === step) return;
    setDirection(next > step ? "forward" : "back");
    setOpenedStep(next);
    setError(null);
    setMoreServicesOpen(false);
    // O título do passo recebe o foco: o leitor de tela diz onde a pessoa está.
    pendingFocusRef.current = () =>
      titleRef.current?.focus({ preventScroll: true });
  }

  // Com teclado, a busca já nasce pronta para digitar; no toque, abrir o
  // teclado sozinho taparia metade das clientes.
  useEffect(() => {
    if (openedStep !== 0 || direction !== null) return;
    if (window.matchMedia?.("(pointer: fine)").matches)
      formRef.current?.querySelector<HTMLElement>("input")?.focus();
  }, [direction, openedStep]);

  function resetSlotChoice() {
    hold.release();
    setStartTime("");
    setConflict(null);
  }

  function chooseCustomer(customer: Customer) {
    resetSlotChoice();
    setChosenCustomerId(customer.id);
    setCustomerName("");
    setCustomerPhone("");
    setNameCommitted(false);
    // Trocar de cliente com o serviço já escolhido volta direto ao horário.
    goTo(serviceReady ? 2 : 1);
  }

  /** "Cadastrar": o nome digitado vira cliente nova, com telefone opcional. */
  function commitName() {
    setDuplicateName(newName);
    setChosenCustomerId(null);
    setNameCommitted(true);
  }

  function changeName(value: string) {
    if (chosenCustomerId) resetSlotChoice();
    setChosenCustomerId(null);
    setNameCommitted(false);
    setCustomerName(value);
  }

  /**
   * "Revisar N agendamentos": a prévia de série (Goal009) reserva cada
   * ocorrência, inclusive a primeira, então a reserva do horário avulso é
   * liberada antes — e a prévia espera a liberação assentar.
   */
  async function reviewSeries() {
    if (busy || !startTime || other) return;
    setBusy(true);
    setError(null);
    try {
      await hold.releaseSettled();
      const result =
        await getProductServices().calendar.previewAppointmentSeries({
          customerId: selectedCustomer?.id,
          firstDate: date,
          firstStartTime: startTime,
          intervalDays,
          occurrenceCount: repeatCount,
          serviceDurations: serviceDurations.length
            ? serviceDurations
            : undefined,
          serviceIds,
        });
      seriesHoldsRef.current = result
        .map((item) => item.holdId)
        .filter((value): value is string => Boolean(value));
      setSeriesPreview(result);
    } catch (caught) {
      setError(
        bookingError(caught, "Não foi possível revisar os agendamentos."),
      );
    } finally {
      setBusy(false);
    }
  }

  /**
   * Fecha a revisão e espera as reservas dela caírem: pedir o horário antes
   * disso batia na reserva da própria tela, e a agenda recusava um horário
   * livre (revisão de 2026-12-25).
   */
  async function dropReview() {
    const holds = seriesHoldsRef.current;
    seriesHoldsRef.current = [];
    setSeriesPreview(null);
    setBusy(true);
    await releaseHolds(holds);
    setBusy(false);
  }

  function finishSeries(created: Appointment[], leftover: string[]) {
    // As reservas confirmadas viraram atendimento; só as das datas puladas
    // ainda existem.
    void releaseHolds(leftover);
    seriesHoldsRef.current = [];
    forgetAgendaChanges();
    const first = created[0];
    if (!first) return;
    rememberAppointment(first);
    router.replace(appointmentHref(first.id, returnTo));
  }

  function toggleService(service: Service) {
    const next = serviceIds.includes(service.id)
      ? serviceIds.filter((id) => id !== service.id)
      : [...serviceIds, service.id];
    resetSlotChoice();
    setSlots([]);
    setError(null);
    setOther(false);
    setServiceIds(next);
    setValueCents(undefined);
    setSlotsLoading(next.length > 0);
    // O ajuste é do serviço neste atendimento: desmarcar o serviço o desfaz.
    if (!next.includes(service.id) && service.id in durationOverrides) {
      setDurationOverrides(({ [service.id]: _removed, ...rest }) => rest);
    }
  }

  /** Duração nova de um serviço (D-207): o horário escolhido é refeito. */
  function changeDuration(service: Service, minutes: number) {
    resetSlotChoice();
    setSlots([]);
    setSlotsLoading(true);
    setError(null);
    setDurationOverrides((current) => {
      const { [service.id]: _previous, ...rest } = current;
      return minutes === service.durationMinutes
        ? rest
        : { ...rest, [service.id]: minutes };
    });
  }

  function chooseOtherService(service: Service) {
    setMoreServicesOpen(false);
    setPromotedIds((current) =>
      current.includes(service.id) ? current : [...current, service.id],
    );
    if (!serviceIds.includes(service.id)) toggleService(service);
    pendingFocusRef.current = () =>
      serviceChipsRef.current
        ?.querySelector<HTMLInputElement>(`input[value="${service.id}"]`)
        ?.focus();
  }

  function toggleOther() {
    resetSlotChoice();
    setSlots([]);
    setSlotsLoading(false);
    setError(null);
    setServiceIds([]);
    setValueCents(undefined);
    setManualTime("");
    setOther((current) => !current);
  }

  function changeDate(value: string) {
    forgetWantedTime();
    setDate(value);
    setSlots([]);
    setSlotsLoading(!other && serviceIds.length > 0);
    resetSlotChoice();
    setError(null);
  }

  /** A pessoa escolheu outro dia ou outra hora: a tocada na Agenda acabou. */
  function forgetWantedTime() {
    wantedTimeRef.current = null;
    setWantedTaken(null);
  }

  async function openConflict(time: string, reason = "") {
    // A agenda mudou desde a última leitura: sem reler, o horário recusado e
    // os vizinhos continuavam oferecidos como livres (2026-12-25).
    setSlotsVersion((current) => current + 1);
    setShowManual(false);
    setConflict({
      entries: null,
      loading: true,
      reason,
      startTime: time,
    });
    const entries = await readOccupancy(date, calendar?.timezone);
    setConflict((current) =>
      current && current.startTime === time
        ? {
            ...current,
            entries:
              entries === null
                ? null
                : occupyingEntries(entries, {
                    date,
                    durationMinutes,
                    startTime: time,
                  }),
            loading: false,
          }
        : current,
    );
  }

  /** O dia está cheio: vai para o próximo com vaga para estes serviços. */
  async function goToNextFreeDay() {
    if (searchingDay) return;
    setSearchingDay(true);
    setError(null);
    try {
      const [next] = await getProductServices().calendar.getAvailability({
        days: 60,
        maxSlots: 1,
        serviceDurations: serviceDurations.length
          ? serviceDurations
          : undefined,
        serviceIds,
        startDate: isoDate(addDays(parseDate(date), 1)),
      });
      if (next) changeDate(next.date);
      else setError("Nenhum horário livre nos próximos 60 dias.");
    } catch (caught) {
      setError(bookingError(caught, "Não foi possível procurar outro dia."));
    } finally {
      setSearchingDay(false);
    }
  }

  async function chooseTime(time: string) {
    if (!time || busy) return;
    setError(null);
    setConflict(null);
    setStartTime(time);
    // "Outro, sem cadastro" não tem serviço, e o hold exige serviço: a
    // proteção contra choque fica por conta da recusa 409 na criação.
    if (other) return;
    try {
      await hold.reserve({
        customerId: selectedCustomer?.id,
        date,
        serviceDurations: serviceDurations.length
          ? serviceDurations
          : undefined,
        serviceIds,
        startTime: time,
      });
    } catch (caught) {
      if (isSlotRefusal(caught)) {
        await openConflict(time);
        return;
      }
      setError(bookingError(caught, "Não foi possível reservar o horário."));
    }
  }

  useEffect(() => {
    chooseWantedRef.current = (time) => void chooseTime(time);
  });

  /** "Voltar": nada é criado, as reservas da revisão voltam e o horário escolhido é reservado de novo. */
  async function closeReview() {
    await dropReview();
    if (startTime && mountedRef.current) await chooseTime(startTime);
  }

  async function retryReview() {
    await dropReview();
    if (mountedRef.current) await reviewSeries();
  }

  async function create(overlapNote?: string) {
    if (busy || !startTime) return;
    setBusy(true);
    setError(null);
    try {
      const input: CreateAppointmentInput = {
        comments: comments.trim() || undefined,
        customerId: selectedCustomer?.id,
        customerName: selectedCustomer ? undefined : customerName.trim(),
        customerPhone: selectedCustomer
          ? undefined
          : customerPhone.trim() || undefined,
        date,
        durationMinutes: other ? otherMinutes : undefined,
        holdId: other ? undefined : (hold.holdId ?? undefined),
        overlapOverride: overlapNote === undefined ? undefined : true,
        overlapOverrideReason: overlapNote || undefined,
        serviceDurations:
          !other && serviceDurations.length ? serviceDurations : undefined,
        serviceIds: other ? [] : serviceIds,
        startTime,
        title: other ? otherTitle.trim() : undefined,
      };
      const { calendar: agenda } = getProductServices();
      let appointment = await agenda.createAppointment(
        input,
        attemptKey(input),
      );
      if (typeof valueCents === "number" && valueCents !== standardCents) {
        try {
          const { finalValue } = await agenda.setAppointmentFinalValue(
            appointment.id,
            { amount: valueCents / 100 },
          );
          appointment = { ...appointment, finalValue };
        } catch {
          // O horário já é dela: recusar tudo faria marcar duas vezes.
          showToast("Agendado, mas o valor não foi salvo. Toque em Alterar valor.");
        }
      }
      // O que a Agenda leu antes da criação deixou de valer (D-167).
      forgetAgendaChanges();
      rememberAppointment(appointment);
      // O botão segue ocupado até a tela sair: liberado antes, um segundo
      // toque numa rede lenta era lido como outro pedido (2026-12-25).
      router.replace(appointmentHref(appointment.id, returnTo));
    } catch (caught) {
      setBusy(false);
      if (isHoldLostError(caught)) {
        hold.markLost();
        setStartTime("");
        setConflict(null);
        setError(holdLostMessage(caught));
        setSlotsVersion((current) => current + 1);
        return;
      }
      if (isSlotRefusal(caught)) {
        hold.release();
        await openConflict(startTime, overlapNote);
        return;
      }
      setError(bookingError(caught, "Não foi possível criar o agendamento."));
    }
  }

  function submitOverride() {
    if (!conflict || conflict.loading || busy) return;
    setStartTime(conflict.startTime);
    void create(conflict.reason.trim());
  }

  function chooseAnotherTime() {
    resetSlotChoice();
    setManualTime("");
    setShowManual(false);
    setFocusTimeRequest((current) => current + 1);
  }

  // A mensagem fica junto do botão que falhou, sempre à vista (2026-12-25).
  const errorNotice = error && (
    <p className="form-error" role="alert">
      {error}
    </p>
  );
  const holdText =
    hold.phase === "held" && hold.expiresAt
      ? `Reservado até ${clockLabel(hold.expiresAt, calendar?.timezone)}`
      : hold.phase === "none"
        ? ""
        : holdNotice(hold, calendar?.timezone);

  return (
    <AppointmentFlowShell
      agendaBar={false}
      appointmentRoute={{ date }}
      backHref={internalReturnTo(returnTo) ?? "/agenda"}
      calendar={calendar}
      closeLabel="Fechar novo agendamento"
      loading={loading}
      title="Novo agendamento"
    >
      {loading || !calendar ? (
        errorNotice
      ) : !calendar.capabilities.createAppointments ? (
        <ReadOnlyState operation="criar agendamentos" />
      ) : (
        <form
          aria-label="Novo agendamento"
          className="booking"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (step < 2) {
              if (reachable > step) goTo((step + 1) as BookingStep);
            } else if (conflict) submitOverride();
            else if (canSubmit && repeating) void reviewSeries();
            else if (canSubmit) void create();
          }}
          ref={formRef}
        >
          <BookingSteps
            onGo={goTo}
            reachable={reachable}
            step={step}
            values={[
              customerChosen ? whoName : "",
              serviceReady ? stepService : "",
              startTime
                ? `${weekdayShort(date)} ${parseDate(date).getDate()}, ${startTime}`
                : "",
            ]}
          />
          <div className={stepClass} key={step}>
            {step === 0 && (
              <CustomerStep
                customers={customers}
                name={customerName}
                newCustomer={nameCommitted}
                onChoose={chooseCustomer}
                onCommitName={commitName}
                onName={changeName}
                onPhone={setCustomerPhone}
                phone={customerPhone}
                phoneIncomplete={phoneIncomplete}
                sameName={sameName}
                selectedId={chosenCustomerId}
                titleRef={titleRef}
              />
            )}
            {step === 1 && (
              <div className="booking-panel">
                {selectedCustomer && (
                  <CustomerChargeNotice
                    customerId={selectedCustomer.id}
                    key={selectedCustomer.id}
                    name={personLabel(selectedCustomer)}
                  />
                )}
                <h2 ref={titleRef} tabIndex={-1}>
                  O que vai ser feito?
                </h2>
                {!other && selectableServices.length === 0 && (
                  <p className="booking-hint">
                    Nenhum serviço disponível para agendamento.
                  </p>
                )}
                {!other && (
                  <div
                    aria-label="Serviços"
                    className="booking-tiles"
                    ref={serviceChipsRef}
                    role="group"
                  >
                    {visibleServices.map((item) => (
                      <label className="booking-tile" key={item.id}>
                        <span
                          aria-hidden="true"
                          className="agenda-appt-service-dot"
                          {...swatchProps(colors.get(item.id))}
                        />
                        <input
                          checked={serviceIds.includes(item.id)}
                          onChange={() => toggleService(item)}
                          type="checkbox"
                          value={item.id}
                        />
                        <span className="booking-tile-text">
                          <strong>{item.name}</strong>
                          <span className="sr-only"> · </span>
                          <small>
                            {durationLabel(item.durationMinutes ?? 0)} ·{" "}
                            {totalLabel(agreementTotal([item]))}
                          </small>
                        </span>
                        <Icon name="check" />
                      </label>
                    ))}
                    {otherServices.length > 0 && (
                      <button
                        aria-haspopup="dialog"
                        className="booking-tile is-dashed"
                        onClick={() => setMoreServicesOpen(true)}
                        type="button"
                      >
                        <span className="booking-tile-text">
                          <strong>Ver outros serviços</strong>
                          <small>Mais {otherServices.length}</small>
                        </span>
                      </button>
                    )}
                  </div>
                )}
                {moreServicesOpen && (
                  <MoreServicesSheet
                    colors={colors}
                    onChoose={chooseOtherService}
                    onClose={() => setMoreServicesOpen(false)}
                    services={otherServices}
                  />
                )}
                {other && (
                  <div className="booking-other">
                    <label className="field">
                      <span className="label">Título do atendimento</span>
                      <input
                        className="input"
                        maxLength={200}
                        onChange={(event) => {
                          resetSlotChoice();
                          setOtherTitle(event.target.value);
                        }}
                        value={otherTitle}
                      />
                    </label>
                    <label className="field">
                      <span className="label">Duração em minutos</span>
                      <input
                        className="input"
                        inputMode="numeric"
                        max={1440}
                        min={1}
                        onChange={(event) => {
                          setOtherDuration(event.target.value);
                          setConflict(null);
                        }}
                        type="number"
                        value={otherDuration}
                      />
                    </label>
                  </div>
                )}
                <div className="booking-links">
                  {!other && selectedServices.length > 0 && !durationsShown && (
                    <button
                      aria-controls="agenda-new-durations"
                      aria-expanded={false}
                      className="booking-link"
                      onClick={() => {
                        setDurationsOpen(true);
                        pendingFocusRef.current = () =>
                          document
                            .getElementById("agenda-new-durations")
                            ?.querySelector<HTMLInputElement>("input")
                            ?.focus();
                      }}
                      type="button"
                    >
                      <Icon name="clock" />
                      Ajustar duração
                    </button>
                  )}
                  <button
                    aria-pressed={other}
                    className="booking-link"
                    onClick={toggleOther}
                    type="button"
                  >
                    {other ? "Escolher um serviço" : "Outro, sem cadastro"}
                  </button>
                </div>
                {durationsShown && (
                  <div
                    aria-labelledby="agenda-new-durations-title"
                    className={clsx(
                      "agenda-duration-list booking-durations",
                      !reducedMotion && "motion-enter",
                    )}
                    id="agenda-new-durations"
                    role="group"
                  >
                    <span
                      className="agenda-duration-heading"
                      id="agenda-new-durations-title"
                    >
                      Duração neste atendimento
                    </span>
                    {selectedServices.map((item) => (
                      <ServiceDurationStepper
                        color={colors.get(item.id)}
                        defaultMinutes={item.durationMinutes}
                        disabled={busy}
                        key={item.id}
                        name={item.name}
                        onChange={(minutes) => changeDuration(item, minutes)}
                        value={minutesFor(item)}
                      />
                    ))}
                    <p className="agenda-duration-hint">
                      Vale só para este agendamento. O serviço continua com a
                      duração de sempre.
                    </p>
                  </div>
                )}
              </div>
            )}
            {step === 2 && (
              <div className="booking-panel">
                <DayStrip
                  closedWeekdays={closedWeekdays}
                  onChange={changeDate}
                  title={whenDateLabel(date)}
                  titleRef={titleRef}
                  value={date}
                />
                {conflict ? (
                  <div className="booking-conflict">
                    <SlotConflictNotice
                      availability={availabilitySettings}
                      date={date}
                      durationMinutes={durationMinutes}
                      entries={conflict.entries}
                      loading={conflict.loading}
                      startTime={conflict.startTime}
                    />
                    {repeating && (
                      <p className="agenda-new-once" role="status">
                        O encaixe não se repete: só este atendimento será
                        criado.
                      </p>
                    )}
                    <OverlapNoteField
                      id="agenda-new-reason"
                      onChange={(reason) =>
                        setConflict((current) =>
                          current ? { ...current, reason } : current,
                        )
                      }
                      value={conflict.reason}
                    />
                  </div>
                ) : (
                  <>
                    <section aria-label="Horário" className="booking-times">
                      {!other && (
                        <div className="booking-times-head">
                          <span>
                            Livres para {durationLabel(durationMinutes)}
                          </span>
                          <button
                            aria-expanded={showManual}
                            className="booking-link"
                            onClick={() => setShowManual((current) => !current)}
                            type="button"
                          >
                            Outro horário
                          </button>
                        </div>
                      )}
                      {(other || showManual) && (
                        <div className="booking-manual">
                          <label className="field">
                            <span className="label">
                              {other
                                ? "Que horas começa?"
                                : "Outro horário, fora dos oferecidos"}
                            </span>
                            <TimeField
                              businessHours={businessHours}
                              className="input"
                              duration={durationMinutes}
                              minuteStep={15}
                              onValueChange={(value) => {
                                setManualTime(value);
                                // Sem serviço não há reserva: a hora digitada
                                // já é a escolha.
                                if (other) void chooseTime(value);
                              }}
                              value={manualTime}
                            />
                          </label>
                          {!other && (
                            <button
                              className="btn btn-secondary"
                              disabled={!manualTime}
                              onClick={() => {
                                forgetWantedTime();
                                void chooseTime(manualTime);
                              }}
                              type="button"
                            >
                              Usar este horário
                            </button>
                          )}
                        </div>
                      )}
                      {!other && !slotsLoading && wantedTaken && !startTime && (
                        <p className="booking-hint" role="status">
                          Às {wantedTaken} não cabem{" "}
                          {durationLabel(durationMinutes)}. Escolha outro
                          horário.
                        </p>
                      )}
                      {other ? null : slotsLoading ? (
                        <SlotBoardLoading />
                      ) : slotsFailed ? (
                        <div className="booking-empty" role="alert">
                          <p>
                            Não foi possível consultar os horários disponíveis.
                          </p>
                          <button
                            className="btn btn-secondary"
                            onClick={() => {
                              setSlotsLoading(true);
                              setSlotsVersion((current) => current + 1);
                            }}
                            type="button"
                          >
                            Tentar novamente
                          </button>
                        </div>
                      ) : slots.length === 0 && !startTime ? (
                        <div className="booking-empty">
                          <p>Nenhum horário livre neste dia.</p>
                          <Button
                            loading={searchingDay}
                            onClick={() => void goToNextFreeDay()}
                            type="button"
                            variant="secondary"
                          >
                            Ver próximo dia livre
                          </Button>
                        </div>
                      ) : (
                        <SlotBoard
                          onChoose={(time) => {
                            forgetWantedTime();
                            void chooseTime(time);
                          }}
                          selected={startTime}
                          slots={slots}
                        />
                      )}
                    </section>
                    <div className="booking-extras">
                      {startTime && !other && (
                        <div className="agenda-new-repeat">
                          <div className="agenda-new-repeat-row">
                            <span
                              className="agenda-new-repeat-label"
                              id="agenda-new-repeat-label"
                            >
                              Repetir este atendimento
                            </span>
                            <button
                              aria-checked={repeat}
                              aria-labelledby="agenda-new-repeat-label"
                              className="agenda-days-switch"
                              disabled={busy}
                              onClick={() => setRepeat((current) => !current)}
                              role="switch"
                              type="button"
                            >
                              <span
                                aria-hidden="true"
                                className="agenda-days-knob"
                              />
                            </button>
                          </div>
                          {repeat && (
                            <RepeatFields
                              count={repeatCount}
                              intervalDays={intervalDays}
                              onCount={setRepeatCount}
                              onInterval={setRepeatInterval}
                              suggestedDays={suggestedInterval}
                            />
                          )}
                        </div>
                      )}
                      {startTime &&
                        !repeating &&
                        (showValue ? (
                          <div className="field">
                            <label className="field">
                              <span className="label">
                                Valor deste agendamento
                              </span>
                              <CurrencyInput
                                aria-describedby="agenda-new-value-help"
                                className="input"
                                // Trocar o serviço traz o preço dele de volta.
                                key={serviceIds.join()}
                                defaultValueCents={
                                  valueCents === undefined
                                    ? standardCents
                                    : valueCents
                                }
                                onValueChange={setValueCents}
                                placeholder="0,00"
                              />
                            </label>
                            <p className="field-help" id="agenda-new-value-help">
                              Vale só para este agendamento. O preço do serviço
                              não muda.
                            </p>
                          </div>
                        ) : (
                          <button
                            aria-expanded={false}
                            className="booking-link"
                            onClick={() => setShowValue(true)}
                            type="button"
                          >
                            <Icon name="nav-wallet" />
                            Alterar valor
                            {!other && total.amount !== null
                              ? ` · ${totalLabel(total)}`
                              : ""}
                          </button>
                        ))}
                      {showComments ? (
                        <label className="field">
                          <span className="label">Observações</span>
                          <textarea
                            className="input agenda-new-textarea"
                            maxLength={2_000}
                            onChange={(event) =>
                              setComments(event.target.value)
                            }
                            rows={3}
                            value={comments}
                          />
                        </label>
                      ) : (
                        <button
                          aria-expanded={false}
                          className="booking-link"
                          onClick={() => setShowComments(true)}
                          type="button"
                        >
                          <Icon name="plus" />
                          Adicionar observação
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
          {step === 0 && nameCommitted && (
            <BookingFooter
              error={errorNotice}
              summary={
                phoneIncomplete
                  ? "Complete o telefone com DDD ou deixe em branco."
                  : undefined
              }
            >
              <Button
                className="booking-cta"
                disabled={!customerChosen}
                type="submit"
              >
                Continuar
              </Button>
            </BookingFooter>
          )}
          {step === 1 && (
            <BookingFooter
              backLabel="Voltar para Cliente"
              error={errorNotice}
              onBack={() => goTo(0)}
              summary={
                other ? (
                  otherReady ? undefined : (
                    "Informe o título e a duração."
                  )
                ) : selectedServices.length === 0 ? (
                  "Escolha ao menos um serviço."
                ) : (
                  <>
                    <strong>
                      {durationLabel(servicesMinutes)} · {totalLabel(total)}
                    </strong>
                    <small>
                      {selectedServices.length}{" "}
                      {selectedServices.length === 1 ? "serviço" : "serviços"}
                    </small>
                  </>
                )
              }
            >
              <Button
                className="booking-cta"
                disabled={!serviceReady}
                type="submit"
              >
                Escolher horário
              </Button>
            </BookingFooter>
          )}
          {step === 2 &&
            (conflict ? (
              <BookingFooter error={errorNotice}>
                <Button
                  className="booking-cta"
                  disabled={busy}
                  onClick={chooseAnotherTime}
                  type="button"
                  variant="secondary"
                >
                  Escolher outro horário
                </Button>
                <Button
                  className="booking-cta"
                  disabled={conflict.loading}
                  loading={busy}
                  onClick={submitOverride}
                  type="button"
                >
                  Encaixar mesmo assim
                </Button>
              </BookingFooter>
            ) : (
              <BookingFooter
                backLabel="Voltar para Serviço"
                error={errorNotice}
                onBack={() => goTo(1)}
                summary={
                  startTime ? (
                    <>
                      <strong>
                        {endTimeLabel(startTime, durationMinutes)}
                      </strong>
                      <small role="status">
                        {!other && holdText
                          ? holdText
                          : durationLabel(durationMinutes)}
                      </small>
                    </>
                  ) : hold.phase === "expired" ? (
                    <small role="status">{holdText}</small>
                  ) : (
                    "Escolha um horário."
                  )
                }
              >
                <Button
                  className="booking-cta"
                  disabled={!canSubmit}
                  loading={busy}
                  type="submit"
                >
                  {submitLabel}
                </Button>
              </BookingFooter>
            ))}
          {seriesPreview && (
            <RepeatReviewSheet
              comments={comments.trim() || undefined}
              customer={
                selectedCustomer
                  ? { customerId: selectedCustomer.id }
                  : {
                      customerName: customerName.trim(),
                      customerPhone: customerPhone.trim() || undefined,
                    }
              }
              customerLabel={
                selectedCustomer
                  ? personLabel(selectedCustomer)
                  : customerName.trim()
              }
              intervalDays={intervalDays}
              occurrences={seriesPreview}
              onBack={() => void closeReview()}
              onConfirmed={finishSeries}
              onRetry={() => void retryReview()}
              serviceIds={serviceIds}
              serviceLabel={selectedServices
                .map((item) => item.name)
                .join(" + ")}
              unitPrice={
                total.type === "NONE" || total.amount === null
                  ? null
                  : {
                      amount: total.amount,
                      startingAt: total.type === "STARTING_AT",
                    }
              }
            />
          )}
        </form>
      )}
    </AppointmentFlowShell>
  );
}

/**
 * A recusa `409 SLOT_UNAVAILABLE` chega do BFF real como `UPSTREAM_ERROR` com
 * o código de origem em `details.upstreamCode`; os dois formatos valem.
 */
function isSlotRefusal(caught: unknown): boolean {
  return isSlotConflictError(caught);
}

interface ConflictState {
  entries: AgendaEntry[] | null;
  loading: boolean;
  reason: string;
  startTime: string;
}

/**
 * Ocupação real do dia, para dizer o que toma o intervalo recusado. Falha de
 * leitura devolve `null` — a tela diz que não conseguiu listar, em vez de
 * afirmar que nada ocupa.
 */
export async function readOccupancy(
  date: string,
  timezone?: string | null,
): Promise<AgendaEntry[] | null> {
  try {
    const [appointments, timeBlocks] = await Promise.all([
      getProductServices().calendar.listAppointments({
        endDate: date,
        startDate: date,
      }),
      getProductServices().calendar.listTimeBlocks({
        endDate: date,
        startDate: date,
      }),
    ]);
    return buildAgendaEntries({
      appointments,
      exceptions: [],
      timeBlocks,
      timezone,
    });
  } catch {
    return null;
  }
}

export interface AgreementTotal {
  amount: number | null;
  /** Sem valor porque algum serviço é "sob consulta", não por falta do preço. */
  onRequest?: boolean;
  type: "FIXED" | "STARTING_AT" | "NONE";
}

/**
 * Mesma regra única do total do acordo do Scheduling (`computeAgreementTotal`,
 * Goal007), reimplementada aqui por decisão de contrato (D-011): os dois lados
 * não compartilham pacote para este cálculo. Qualquer item `ON_REQUEST` ou
 * `NOT_INFORMED` derruba o total — a tela não fabrica valor fechado, e o
 * `totalPriceType` que o contrato devolve depois da criação é a mesma coisa.
 */
export function agreementTotal(
  items: Array<{ price: number | null; priceType: Service["priceType"] }>,
): AgreementTotal {
  if (items.length === 0) return { amount: null, type: "NONE" };
  const hasUnpriced = items.some(
    (item) =>
      item.priceType === "ON_REQUEST" || item.priceType === "NOT_INFORMED",
  );
  if (hasUnpriced)
    return {
      amount: null,
      onRequest: items.some((item) => item.priceType === "ON_REQUEST"),
      type: "NONE",
    };
  const amount = items.reduce((sum, item) => sum + (item.price ?? 0), 0);
  const allFixed = items.every((item) => item.priceType === "FIXED");
  return { amount, type: allFixed ? "FIXED" : "STARTING_AT" };
}

export function totalLabel(total: AgreementTotal): string {
  if (total.type === "NONE" || total.amount === null)
    return total.onRequest ? "Sob consulta" : "Sem preço informado";
  if (total.type === "STARTING_AT") {
    return `A partir de ${formatMoney(total.amount)}`;
  }
  return formatMoney(total.amount);
}

/** "Hoje, 13 de outubro", "Amanhã, …", "Quinta, 16 de outubro". */
function whenDateLabel(date: string): string {
  // Meia-noite local: `parseDate` devolve meio-dia, e meio dia de diferença
  // arredondava hoje para "Amanhã".
  const parsed = parseIsoDate(date) ?? parseDate(date);
  const diff = daysFromToday(parsed);
  const weekday =
    diff === 0
      ? "Hoje"
      : diff === 1
        ? "Amanhã"
        : capitalize(WEEKDAYS[parsed.getDay()].replace("-feira", ""));
  return `${weekday}, ${parsed.getDate()} de ${MONTHS[parsed.getMonth()]}`;
}

function clockLabel(iso: string, timezone?: string | null): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeStyle: "short",
    timeZone: timezone ?? undefined,
  }).format(new Date(iso));
}

/** "14:30 – 15:15"; sem duração, só o início. */
function endTimeLabel(startTime: string, durationMinutes: number): string {
  const start = parseClock(startTime);
  if (!start || durationMinutes <= 0) return startTime;
  const total = (clockMinutes(start) + durationMinutes) % 1440;
  return `${startTime} – ${formatClock({ hour: Math.floor(total / 60), minute: total % 60 })}`;
}
