"use client";

import clsx from "clsx";
import Link from "next/link";
import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  BffHttpError,
  type RevenueAppointmentKind,
  type RevenuePeriod,
  type RevenueReport,
} from "@/data";
import { Icon } from "@/shared/icons/Icon";
import { useShellConfig } from "@/shared/layout/ShellConfig";
import { AnimatedNumber } from "@/shared/motion/AnimatedNumber";
import { GlideGroup } from "@/shared/motion/GlideGroup";
import { useDeferredLoading } from "@/shared/motion/useDeferredLoading";
import { getProductServices } from "@/shared/runtime/ProductRuntime";
import { recall, remember } from "@/shared/runtime/sessionMemory";
import { useOptionalSystemStatus } from "@/shared/runtime/systemStatus";
import { serviceColorOf, swatchProps } from "@/shared/serviceColor";
import { BrandLoader } from "@/shared/ui/Brand";
import { StatePanel } from "@/shared/ui/States";

import { AiValueCard } from "./AiValueCard";
import { RevenueAppointmentsDialog } from "./RevenueAppointmentsDialog";
import { RevenueChart } from "./RevenueChart";
import { revenueCustomersHref } from "./RevenueCustomersScreen";
import {
  adjacentPeriodDate,
  bestBar,
  chartBars,
  comparison,
  countLabel,
  cutTime,
  formatMoney,
  isCurrentPeriod,
  MONEY_FORMAT,
  PERIOD_OPTIONS,
  periodRange,
  periodTitle,
  rangeLabel,
  type RevenueView as View,
  shareLabels,
  strongestWeekday,
  viewFromQuery,
  viewQuery,
  WEEK_ORDER,
  weekdayName,
  weekdayShort,
} from "./revenueFormat";

/** O período na tela: o pedido, enquanto a leitura não chega; depois, o lido. */
type Shown = Pick<RevenueReport, "period" | "start" | "end" | "today">;

const ROUTE = "/faturamento";
const VIEW_MEMORY_KEY = "revenue:view";

function viewHref(view: View): string {
  return view.period === "month" && !view.date
    ? ROUTE
    : `${ROUTE}?${viewQuery(view)}`;
}

/** O período do endereço, só quando o endereço já é o desta tela. */
function viewFromLocation(): View | null {
  if (typeof window === "undefined" || window.location.pathname !== ROUTE) {
    return null;
  }
  return viewFromQuery(new URLSearchParams(window.location.search));
}

function memoryKey(view: View): string {
  return `revenue:${view.period}:${view.date ?? "hoje"}`;
}

/**
 * Faturamento (D-177): quanto a profissional atendeu no dia, na semana, no
 * mês ou no ano, e de onde vem a receita. Os totais chegam somados do
 * servidor. Sem esqueleto (D-168): a última leitura da aba aparece na hora;
 * sem ela, a área fica vazia e o "A" animado só aparece se a leitura passar
 * de ~150 ms. Trocar de período muda o título na hora e mantém os números
 * anteriores, apagados, até os novos chegarem. O período fica no endereço:
 * recarregar mantém, e o "voltar" depois de abrir uma barra volta ao gráfico.
 */
export function RevenueScreen() {
  const [view, setView] = useState<View>(
    () =>
      viewFromLocation() ??
      recall<View>(VIEW_MEMORY_KEY) ?? { period: "month" },
  );
  const [report, setReport] = useState<RevenueReport | null>(
    () => recall<RevenueReport>(memoryKey(view)) ?? null,
  );
  const [arriving] = useState(() => !report);
  const [pending, setPending] = useState(!report);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [aiListOpen, setAiListOpen] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const aiOff = useOptionalSystemStatus()?.aiView === "off";

  // Trocar de período mostra na hora o que a aba já leu dele; o resto fica na
  // tela até a leitura nova chegar.
  const go = useCallback((next: View) => {
    const remembered = recall<RevenueReport>(memoryKey(next));
    if (remembered) setReport(remembered);
    setPending(true);
    setView(next);
  }, []);
  // A barra abre outro período: entra no histórico e começa do topo, onde o
  // título diz qual é.
  const openBar = (next: View) => {
    if (window.location.pathname === ROUTE) {
      window.history.pushState(null, "", viewHref(next));
    }
    go(next);
    window.scrollTo(0, 0);
    titleRef.current?.focus({ preventScroll: true });
  };
  const retry = () => {
    setPending(true);
    setReload((value) => value + 1);
  };

  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname !== ROUTE) return;
      go(viewFromLocation() ?? { period: "month" });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [go]);

  useEffect(() => {
    const { pathname, search } = window.location;
    if (pathname === ROUTE && pathname + search !== viewHref(view)) {
      window.history.replaceState(null, "", viewHref(view));
    }
  }, [view]);

  useEffect(() => {
    const controller = new AbortController();
    remember(VIEW_MEMORY_KEY, view);
    getProductServices()
      .revenue.get(view, controller.signal)
      .then((result) => {
        remember(memoryKey(view), result);
        setReport(result);
        setError(null);
        setPending(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setPending(false);
        setError(
          caught instanceof BffHttpError
            ? caught.message
            : "Não foi possível carregar o faturamento.",
        );
      });
    return () => controller.abort();
  }, [view, reload]);

  useShellConfig({
    active: "faturamento",
    attention: Boolean(error && !report),
    loading: !report && !error,
    title: "Faturamento",
  });

  const showLoader = useDeferredLoading(!report && !error);
  if (!report && !error) {
    return showLoader ? (
      <BrandLoader inline label="Carregando o faturamento" />
    ) : null;
  }

  if (!report) {
    return (
      <div className="revenue-page">
        <RevenueHeader />
        <StatePanel
          actionLabel="Tentar novamente"
          description={error ?? "Tente novamente em instantes."}
          icon="alert"
          onAction={retry}
          title="Não foi possível carregar o faturamento"
          tone="error"
        />
      </div>
    );
  }

  const shown: Shown = pending
    ? {
        period: view.period,
        ...periodRange(view.period, view.date ?? report.today),
        today: report.today,
      }
    : report;
  const stale = shown.period !== report.period || shown.start !== report.start;

  return (
    <div
      aria-busy={pending}
      className={clsx(
        "revenue-page",
        arriving && "is-arriving",
        stale && "is-stale",
      )}
    >
      <RevenueHeader />
      <PeriodControls
        onChange={(period) =>
          go(
            isCurrentPeriod(shown) ? { period } : { period, date: shown.start },
          )
        }
        onStep={(direction) =>
          go({
            period: shown.period,
            date: adjacentPeriodDate(shown.period, shown.start, direction),
          })
        }
        onToday={() => go({ period: shown.period })}
        shown={shown}
        titleRef={titleRef}
      />
      {error && (
        <div className="revenue-inline-error" role="alert">
          <span>Não foi possível atualizar. {error}</span>
          <button className="btn btn-secondary" onClick={retry} type="button">
            Tentar novamente
          </button>
        </div>
      )}
      <AiValueCard
        aiOff={aiOff}
        onOpenList={() => setAiListOpen(true)}
        report={report}
      />
      <RevenueAppointmentsDialog
        kind={aiListOpen ? "ai_booked" : null}
        onClose={() => setAiListOpen(false)}
        report={report}
      />
      <RevenueBody onOpen={openBar} report={report} />
    </div>
  );
}

function RevenueHeader() {
  return (
    <header className="revenue-header">
      <h1>Faturamento</h1>
      <p>Quanto você atendeu e de onde vem a sua receita.</p>
    </header>
  );
}

function PeriodControls({
  onChange,
  onStep,
  onToday,
  shown,
  titleRef,
}: {
  onChange: (period: RevenuePeriod) => void;
  onStep: (direction: -1 | 1) => void;
  onToday: () => void;
  shown: Shown;
  titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  const current = isCurrentPeriod(shown);
  return (
    <section aria-label="Período" className="revenue-controls">
      <GlideGroup className="revenue-period-tabs" role="group" aria-label="Ver por">
        {PERIOD_OPTIONS.map((option) => (
          <button
            aria-pressed={option.value === shown.period}
            className={clsx(
              "revenue-period-tab",
              option.value === shown.period && "is-active",
            )}
            key={option.value}
            onClick={() => onChange(option.value)}
            type="button"
          >
            {option.label}
          </button>
        ))}
      </GlideGroup>
      <div className="revenue-period-nav">
        <button
          aria-label={STEP_LABELS[shown.period][0]}
          className="icon-btn"
          onClick={() => onStep(-1)}
          type="button"
        >
          <Icon name="chevron-left" />
        </button>
        <h2
          aria-live="polite"
          className="revenue-period-title"
          ref={titleRef}
          tabIndex={-1}
        >
          {periodTitle(shown)}
        </h2>
        <button
          aria-label={STEP_LABELS[shown.period][1]}
          className="icon-btn"
          onClick={() => onStep(1)}
          type="button"
        >
          <Icon name="chevron-right" />
        </button>
        {!current && (
          <button className="revenue-today" onClick={onToday} type="button">
            {todayLabel(shown.period)}
          </button>
        )}
      </div>
    </section>
  );
}

const STEP_LABELS: Record<RevenuePeriod, [string, string]> = {
  day: ["Dia anterior", "Próximo dia"],
  week: ["Semana anterior", "Próxima semana"],
  month: ["Mês anterior", "Próximo mês"],
  year: ["Ano anterior", "Próximo ano"],
};

function capitalizeFirst(value: string): string {
  return value.charAt(0).toLocaleUpperCase("pt-BR") + value.slice(1);
}

function todayLabel(period: RevenuePeriod): string {
  if (period === "day") return "Hoje";
  if (period === "week") return "Esta semana";
  if (period === "month") return "Este mês";
  return "Este ano";
}

function RevenueBody({
  onOpen,
  report,
}: {
  onOpen: (target: View) => void;
  report: RevenueReport;
}) {
  // Qual lista está aberta (D-179): cancelados, faltas ou sem valor.
  const [list, setList] = useState<RevenueAppointmentKind | null>(null);
  const nothing =
    report.billed.count === 0 &&
    report.expected.count === 0 &&
    report.lost.cancelledCount === 0 &&
    report.lost.noShowCount === 0;
  if (nothing) {
    return (
      <StatePanel
        description={
          report.today < report.start
            ? "Ainda não há atendimentos agendados neste período."
            : "Quando você concluir atendimentos, o valor de cada um aparece aqui, somado por dia, semana, mês e ano."
        }
        icon="calendar"
        title="Nenhum atendimento neste período"
      />
    );
  }
  const bars = chartBars(report);
  return (
    <div className="revenue-body">
      <div className="revenue-main">
        <SummaryCard onOpenList={setList} report={report} />
        {bars.length > 0 && (
          <ChartCard bars={bars} onOpen={onOpen} report={report} />
        )}
        <ServicesCard report={report} />
      </div>
      <div className="revenue-side">
        <CustomersCard report={report} />
        <WeekdayCard report={report} />
        <LostCard onOpenList={setList} report={report} />
      </div>
      <RevenueAppointmentsDialog
        kind={list}
        onClose={() => setList(null)}
        report={report}
      />
    </div>
  );
}

function SummaryCard({
  onOpenList,
  report,
}: {
  onOpenList: (kind: RevenueAppointmentKind) => void;
  report: RevenueReport;
}) {
  const change = comparison(report);
  const { billed, expected } = report;
  return (
    <section aria-labelledby="revenue-billed" className="card revenue-summary">
      <h2 className="revenue-eyebrow" id="revenue-billed">
        Faturado
      </h2>
      <p className="revenue-total">
        <AnimatedNumber
          format={MONEY_FORMAT}
          text={formatMoney(billed.amount)}
          value={billed.amount}
        />
      </p>
      <p className="revenue-note">
        Atendimentos concluídos, pelo preço combinado ou pelo valor final que
        você registrou.
      </p>
      {change.kind !== "none" && (
        <p
          className={clsx(
            "revenue-change",
            change.kind === "change" && `is-${change.direction}`,
          )}
        >
          {change.text}
        </p>
      )}
      {change.kind === "change" && report.previous.partial && (
        <p className="revenue-note">
          Comparando {rangeLabel(report.start, report.today)} com{" "}
          {rangeLabel(report.previous.start, report.previous.end)}, até as{" "}
          {cutTime(report)}.
        </p>
      )}
      <dl className="revenue-stats">
        <div className="revenue-stat">
          <dt title="Atendimentos concluídos">Concluídos</dt>
          <dd>
            <AnimatedNumber text={String(billed.count)} value={billed.count} />
          </dd>
        </div>
        {(expected.count > 0 || isCurrentPeriod(report)) && (
          <div className="revenue-stat is-expected">
            <dt>Previsto</dt>
            <dd>
              <AnimatedNumber
                format={MONEY_FORMAT}
                text={formatMoney(expected.amount)}
                value={expected.amount}
              />
              <span className="revenue-stat-sub">
                {expected.count === 0
                  ? "nenhum agendado"
                  : countLabel(expected.count, "agendado", "agendados")}
              </span>
            </dd>
          </div>
        )}
      </dl>
      {billed.unvaluedCount > 0 && (
        <button
          className="revenue-unvalued"
          onClick={() => onOpenList("unvalued")}
          type="button"
        >
          <Icon name="info" />
          <span>
            {countLabel(
              billed.unvaluedCount,
              "atendimento concluído sem valor",
              "atendimentos concluídos sem valor",
            )}{" "}
            (sob consulta, “a partir de” ou sem preço). Registre o valor final
            no atendimento para ele entrar aqui.
            <span className="revenue-unvalued-action">
              {billed.unvaluedCount === 1 ? "Ver qual" : "Ver quais"}
              <Icon name="chevron-right" />
            </span>
          </span>
        </button>
      )}
    </section>
  );
}

function ChartCard({
  bars,
  onOpen,
  report,
}: {
  bars: ReturnType<typeof chartBars>;
  onOpen: (target: View) => void;
  report: RevenueReport;
}) {
  const best = bestBar(bars);
  const yearly = report.period === "year";
  const title = yearly ? "Mês a mês" : "Dia a dia";
  const bestText = best
    ? `${yearly ? "Melhor mês" : "Melhor dia"}: ${best.long}, ${formatMoney(best.amount)}`
    : "Nada faturado ainda neste período.";
  return (
    <section aria-labelledby="revenue-chart" className="card revenue-card">
      <header className="revenue-card-head">
        <h2 id="revenue-chart">{title}</h2>
        <p className="revenue-card-sub">{bestText}</p>
      </header>
      <RevenueChart
        bars={bars}
        caption={`${title}. ${bestText}`}
        onOpen={onOpen}
        period={report.period}
        today={report.today}
      />
    </section>
  );
}

function ServicesCard({ report }: { report: RevenueReport }) {
  const services = report.services;
  const labels = shareLabels(services.map((service) => service.amount));
  return (
    <section aria-labelledby="revenue-services" className="card revenue-card">
      <header className="revenue-card-head">
        <h2 id="revenue-services">Por serviço</h2>
        <p className="revenue-card-sub">
          De onde vem o que você faturou neste período.
        </p>
      </header>
      {services.length === 0 ? (
        <p className="revenue-empty-line">
          Nenhum atendimento concluído neste período.
        </p>
      ) : (
        <>
          {report.billed.amount > 0 && (
            <div aria-hidden="true" className="revenue-mix">
              {services
                .filter((service) => service.amount > 0)
                .map((service) => (
                  <span
                    className="revenue-mix-part"
                    {...swatchProps(serviceColorOf(service), {
                      flexGrow: service.amount,
                    })}
                    key={service.serviceId ?? "outros"}
                  />
                ))}
            </div>
          )}
          <ul className="revenue-service-list">
            {services.map((service, index) => (
              <li
                className="revenue-service"
                {...swatchProps(serviceColorOf(service))}
                key={service.serviceId ?? "outros"}
              >
                <span aria-hidden="true" className="revenue-service-dot" />
                <div className="revenue-service-copy">
                  <span className="revenue-service-name">{service.name}</span>
                  <span className="revenue-service-sub">
                    {countLabel(service.count, "atendimento", "atendimentos")}
                  </span>
                </div>
                <div className="revenue-service-numbers">
                  <span className="revenue-service-amount">
                    {formatMoney(service.amount)}
                  </span>
                  <span className="revenue-service-share">
                    {report.billed.amount > 0
                      ? `${labels[index]} do faturamento`
                      : "sem valor"}
                  </span>
                </div>
                <span aria-hidden="true" className="revenue-service-bar">
                  <span
                    style={{ width: `${Math.round(service.share * 100)}%` }}
                  />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function CustomersCard({ report }: { report: RevenueReport }) {
  if (report.customers.length === 0) return null;
  return (
    <section aria-labelledby="revenue-customers" className="card revenue-card">
      <header className="revenue-card-head">
        <h2 id="revenue-customers">
          <Link
            className="revenue-card-link"
            href={revenueCustomersHref({
              period: report.period,
              date: report.start,
            })}
          >
            Clientes que mais faturaram
            <Icon name="chevron-right" />
          </Link>
        </h2>
      </header>
      <ol className="revenue-rank">
        {report.customers.map((customer, index) => (
          <li className="revenue-rank-row" key={customer.customerId}>
            <span aria-hidden="true" className="revenue-rank-position">
              {index + 1}
            </span>
            <Link
              className="revenue-rank-name"
              href={`/clientes/detalhes?id=${encodeURIComponent(customer.customerId)}`}
            >
              {customer.name?.trim() || "Cliente sem nome"}
            </Link>
            <span className="revenue-rank-numbers">
              <span className="revenue-rank-amount">
                {formatMoney(customer.amount)}
              </span>
              <span className="revenue-rank-count">
                {countLabel(customer.count, "atendimento", "atendimentos")}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <Link
        className="revenue-card-more"
        href={revenueCustomersHref({
          period: report.period,
          date: report.start,
        })}
      >
        Ver todos os clientes
        <Icon name="chevron-right" />
      </Link>
    </section>
  );
}

function WeekdayCard({ report }: { report: RevenueReport }) {
  if (report.period === "day" || report.period === "week") return null;
  const strongest = strongestWeekday(report.weekdays);
  if (!strongest) return null;
  const max = Math.max(...report.weekdays.map((day) => day.amount));
  const percent = Math.round(strongest.share * 100);
  return (
    <section aria-labelledby="revenue-weekday" className="card revenue-card">
      <header className="revenue-card-head">
        <h2 id="revenue-weekday">Dia da semana mais forte</h2>
        <p className="revenue-card-sub">
          {capitalizeFirst(weekdayName(strongest.weekday))}: {percent}% do
          faturado, {formatMoney(strongest.amount)}.
        </p>
      </header>
      <ul className="revenue-weekdays">
        {WEEK_ORDER.map((weekday) => {
          const day = report.weekdays.find((item) => item.weekday === weekday);
          const amount = day?.amount ?? 0;
          return (
            <li
              className={clsx(
                "revenue-weekday",
                weekday === strongest.weekday && "is-best",
              )}
              key={weekday}
            >
              <span aria-hidden="true" className="revenue-weekday-track">
                <span
                  style={{ height: `${max > 0 ? (amount / max) * 100 : 0}%` }}
                />
              </span>
              <span aria-hidden="true" className="revenue-weekday-label">
                {weekdayShort(weekday)}
              </span>
              <span className="sr-only">
                {weekdayName(weekday)}: {formatMoney(amount)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function LostCard({
  onOpenList,
  report,
}: {
  onOpenList: (kind: RevenueAppointmentKind) => void;
  report: RevenueReport;
}) {
  const { lost } = report;
  if (lost.cancelledCount === 0 && lost.noShowCount === 0) return null;
  const amount = lost.cancelledAmount + lost.noShowAmount;
  return (
    <section aria-labelledby="revenue-lost" className="card revenue-card">
      <header className="revenue-card-head">
        <h2 id="revenue-lost">Faltas e cancelamentos</h2>
        <p className="revenue-card-sub">
          {amount > 0
            ? `${formatMoney(amount)} deixaram de entrar neste período.`
            : "Sem valor definido nos atendimentos que não aconteceram."}
        </p>
      </header>
      <div className="revenue-lost">
        <LostStat
          amount={lost.noShowAmount}
          count={lost.noShowCount}
          label={lost.noShowCount === 1 ? "Falta" : "Faltas"}
          onOpen={() => onOpenList("no_show")}
        />
        <LostStat
          amount={lost.cancelledAmount}
          count={lost.cancelledCount}
          label={lost.cancelledCount === 1 ? "Cancelamento" : "Cancelamentos"}
          onOpen={() => onOpenList("cancelled")}
        />
      </div>
    </section>
  );
}

/**
 * Um número de "Faltas e cancelamentos". Com algum atendimento, vira botão
 * que abre a lista deles, com quem cancelou ou registrou a falta (D-179).
 */
function LostStat({
  amount,
  count,
  label,
  onOpen,
}: {
  amount: number;
  count: number;
  label: string;
  onOpen: () => void;
}) {
  const content = (
    <>
      <span className="revenue-lost-label">{label}</span>
      <span className="revenue-lost-value">
        {count}
        {amount > 0 && <span> · {formatMoney(amount)}</span>}
      </span>
    </>
  );
  if (count === 0) return <div className="revenue-lost-stat">{content}</div>;
  return (
    <button
      aria-label={`${label}: ${count}${amount > 0 ? `, ${formatMoney(amount)}` : ""}. Ver quais foram`}
      className="revenue-lost-stat is-action"
      onClick={onOpen}
      type="button"
    >
      {content}
      <span className="revenue-lost-more">
        Ver quais
        <Icon name="chevron-right" />
      </span>
    </button>
  );
}
