"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { LoyaltyCard, LoyaltyOverview, LoyaltyReward } from "@/data";
import { formatMoney } from "@/features/revenue/revenueFormat";
import { Icon, type IconName } from "@/shared/icons/Icon";
import { useShellConfig } from "@/shared/layout/ShellConfig";
import { useDeferredLoading } from "@/shared/motion/useDeferredLoading";
import {
  getProductServices,
  useProductRuntime,
} from "@/shared/runtime/ProductRuntime";
import { recall, remember } from "@/shared/runtime/sessionMemory";
import { useLiveRefresh } from "@/shared/runtime/useLiveRefresh";
import { searchText } from "@/shared/searchText";
import { BrandLoader } from "@/shared/ui/Brand";
import { Button } from "@/shared/ui/Button";
import { StatePanel } from "@/shared/ui/States";
import { showToast } from "@/shared/ui/toastBus";

import { AreaVisitsCard } from "./AreaVisitsCard";
import {
  useCardAccess,
  useLoyaltyAccess,
  useReferralAccess,
} from "./loyaltyAccess";
import {
  announcement,
  customerName,
  hoursLabel,
  missingLabel,
  monthName,
  plural,
  progressDetail,
  rewardDetail,
} from "./loyaltyCopy";
import { LoyaltyPaceCard } from "./LoyaltyPaceCard";

const MEMORY_KEY = "loyalty:overview";
const SHOWN = 5;

/**
 * Fidelidade (D-247): primeiro o que pede ação — prêmios para usar e quem está
 * a uma visita —, depois a previsão do mês e todos os cartões.
 */
export function LoyaltyHubScreen() {
  const router = useRouter();
  const access = useLoyaltyAccess();
  const cardOn = useCardAccess() === true;
  const referralOn = useReferralAccess() === true;
  const [overview, setOverview] = useState<LoyaltyOverview | null>(
    () => recall<LoyaltyOverview>(MEMORY_KEY) ?? null,
  );
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload((value) => value + 1), []);
  useLiveRefresh(refresh);

  // Fora do teste, o endereço leva ao Retorno, que é o que a conta tem.
  useEffect(() => {
    if (access === false) router.replace("/retorno");
  }, [access, router]);

  useEffect(() => {
    if (!access) return;
    const controller = new AbortController();
    getProductServices()
      .loyalty.overview(controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        remember(MEMORY_KEY, next);
        setOverview(next);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [access, reload]);

  useShellConfig({
    active: "retorno",
    attention: failed && !overview,
    loading: !overview && !failed,
    module: "directory",
    title: "Fidelidade",
  });
  const showLoader = useDeferredLoading(!overview && !failed);

  if (!access || (!overview && !failed)) {
    return (
      <div aria-busy="true" className="return-hub">
        {showLoader && <BrandLoader inline label="Carregando a fidelidade" />}
      </div>
    );
  }
  if (!overview) {
    return (
      <div className="return-hub">
        <HubHeader />
        <StatePanel
          actionLabel="Tentar novamente"
          description="Tente novamente em instantes."
          icon="alert"
          onAction={refresh}
          title="Não foi possível carregar a fidelidade"
          tone="error"
        />
      </div>
    );
  }

  const { cards, program, rewards } = overview;
  const others = [
    cardOn
      ? APPEARANCE_SHORTCUT
      : { ...APPEARANCE_SHORTCUT, detail: "Página da cliente e foto de capa" },
    ...(referralOn ? [REFERRAL_SHORTCUT] : []),
    RETURN_SHORTCUT,
  ];
  // Só com a indicação ligada (D-250): nada aqui fala de cartão.
  if (!cardOn) {
    return (
      <div className="return-hub">
        <HubHeader />
        {rewards.length > 0 && <RewardsCard rewards={rewards} />}
        <Shortcuts items={others} />
        <AreaVisitsCard reload={reload} />
      </div>
    );
  }
  if (!program && cards.length === 0 && rewards.length === 0) {
    return (
      <div className="return-hub">
        <HubHeader />
        <Intro />
        <Shortcuts items={others} />
      </div>
    );
  }
  const close = cards.filter((card) => card.visitsLeft <= 1);
  return (
    <div className="return-hub">
      <HubHeader />
      {!program && (
        <p className="loyalty-off" role="status">
          O cartão está desligado: nenhum novo começa, e os que já existem
          seguem até completar ou vencer.
        </p>
      )}
      <RewardsCard rewards={rewards} />
      <CloseCard cards={close} />
      {program && <ForecastCard overview={overview} />}
      <Shortcuts
        items={[
          {
            detail: program
              ? `${program.stampsRequired} selos · ${program.reward.name}`
              : "Desligado",
            href: "/fidelidade/cartao",
            icon: "gift",
            title: "Cartão fidelidade",
          },
          ...others,
        ]}
      />
      <AreaVisitsCard reload={reload} />
      <AllCards cards={cards} total={overview.openCards} />
      <LoyaltyPaceCard />
      {program && (
        <Announcement
          rewardName={program.reward.name}
          stampsRequired={program.stampsRequired}
        />
      )}
    </div>
  );
}

function HubHeader() {
  return (
    <header className="return-hub-header">
      <h1>Fidelidade</h1>
      <p>
        Selos, prêmios e indicações, e o retorno de quem sumiu.
      </p>
    </header>
  );
}

function Intro() {
  const steps = [
    "Cada visita concluída vale 1 selo, sozinha. Voltou no prazo, ganha mais 1.",
    "Completou o cartão, o prêmio aparece no atendimento dela para você usar.",
    "Você escolhe o prêmio e vê quanto ele custa antes de ligar.",
  ];
  return (
    <section
      aria-labelledby="loyalty-intro"
      className="return-card return-how loyalty-intro"
    >
      <header className="return-value-head">
        <span aria-hidden="true" className="return-how-icon">
          <Icon name="gift" />
        </span>
        <h2 className="return-card-title" id="loyalty-intro">
          Crie seu cartão fidelidade
        </h2>
      </header>
      <ol className="return-how-steps">
        {steps.map((step, index) => (
          <li key={step}>
            <span aria-hidden="true" className="return-how-number">
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <Button href="/fidelidade/cartao">Montar meu cartão</Button>
    </section>
  );
}

function RewardsCard({ rewards }: { rewards: LoyaltyReward[] }) {
  const [all, setAll] = useState(false);
  return (
    <section aria-labelledby="loyalty-rewards" className="return-card">
      <div>
        <h2 className="return-card-title" id="loyalty-rewards">
          Prêmios para usar
        </h2>
        <p className="return-card-note">
          {rewards.length === 0
            ? "Quando uma cliente completar o cartão, o prêmio aparece aqui."
            : "Dê baixa no atendimento em que ela usar."}
        </p>
      </div>
      {rewards.length > 0 && (
        <ul className="loyalty-list">
          {(all ? rewards : rewards.slice(0, SHOWN)).map((reward) => (
            <li key={reward.id}>
              <Link
                href={
                  reward.appointmentId
                    ? `/agenda/agendamento?id=${encodeURIComponent(reward.appointmentId)}&voltar=${encodeURIComponent("/fidelidade")}`
                    : `/clientes/detalhes?id=${encodeURIComponent(reward.customerId)}&voltar=${encodeURIComponent("/fidelidade")}`
                }
              >
                <span className="loyalty-copy">
                  <strong>{customerName(reward.customerName)}</strong>
                  <span>{reward.name}</span>
                </span>
                <span className="loyalty-when">{rewardDetail(reward)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <More all={all} onAll={() => setAll(true)} total={rewards.length} />
    </section>
  );
}

function CloseCard({ cards }: { cards: LoyaltyCard[] }) {
  const [all, setAll] = useState(false);
  return (
    <section aria-labelledby="loyalty-close" className="return-card">
      <div>
        <h2 className="return-card-title" id="loyalty-close">
          A uma visita do prêmio
        </h2>
        <p className="return-card-note">
          {cards.length === 0
            ? "Ninguém está a uma visita agora."
            : "Vale chamar quem está sem horário marcado."}
        </p>
      </div>
      {cards.length > 0 && (
        <CardList callable cards={all ? cards : cards.slice(0, SHOWN)} />
      )}
      <More all={all} onAll={() => setAll(true)} total={cards.length} />
    </section>
  );
}

function CardList({
  callable = false,
  cards,
}: {
  /** Quem está sem horário ganha "Chamar", que abre o Retorno com ela. */
  callable?: boolean;
  cards: LoyaltyCard[];
}) {
  return (
    <ul className="loyalty-list">
      {cards.map((card) => (
        <li key={card.id}>
          <Link
            href={`/clientes/detalhes?id=${encodeURIComponent(card.customerId)}&voltar=${encodeURIComponent("/fidelidade")}`}
          >
            <span className="loyalty-copy">
              <strong>{customerName(card.customerName)}</strong>
              <span>
                {missingLabel(card)}
                {card.expiringSoon ? " · selos vencendo" : ""}
              </span>
              <Progress card={card} />
            </span>
            <span className="loyalty-when">{progressDetail(card)}</span>
          </Link>
          {callable && !card.nextVisitDate && (
            <Link
              aria-label={`Chamar ${customerName(card.customerName)}`}
              className="loyalty-call"
              href={`/retorno/chamar?cliente=${encodeURIComponent(card.customerId)}`}
            >
              Chamar
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

function Progress({ card }: { card: LoyaltyCard }) {
  return (
    <span className="loyalty-progress">
      <progress
        aria-label={`${card.stamps} de ${card.stampsRequired} selos`}
        max={card.stampsRequired}
        value={card.stamps}
      />
      <span aria-hidden="true">
        {card.stamps} de {card.stampsRequired}
      </span>
    </span>
  );
}

function More({
  all,
  onAll,
  total,
}: {
  all: boolean;
  onAll: () => void;
  total: number;
}) {
  if (all || total <= SHOWN) return null;
  return (
    <button className="return-link-button" onClick={onAll} type="button">
      Ver todas ({total})
    </button>
  );
}

function ForecastCard({ overview }: { overview: LoyaltyOverview }) {
  const { forecast } = overview;
  return (
    <section aria-labelledby="loyalty-forecast" className="return-card">
      <h2 className="return-card-title" id="loyalty-forecast">
        Prêmios em {monthName(forecast.month)}
      </h2>
      {forecast.rewards === 0 ? (
        <p className="return-card-note">
          Pelos horários marcados, nenhum cartão completa até o fim do mês.
        </p>
      ) : (
        <>
          <p className="loyalty-forecast">
            <strong>
              {plural(forecast.rewards, "cartão deve", "cartões devem")}{" "}
              completar
            </strong>
            {[
              forecast.minutes > 0
                ? `${hoursLabel(forecast.minutes)} de agenda`
                : "",
              forecast.value > 0 ? `${formatMoney(forecast.value)} em prêmios` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="return-card-note">
            Conta só os horários já marcados e os serviços de preço fixo.
          </p>
        </>
      )}
    </section>
  );
}

function AllCards({ cards, total }: { cards: LoyaltyCard[]; total: number }) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const shown = useMemo(() => {
    const wanted = searchText(query);
    return wanted
      ? cards.filter((card) =>
          searchText(card.customerName ?? "").includes(wanted),
        )
      : cards;
  }, [cards, query]);
  return (
    <section
      aria-labelledby="loyalty-cards"
      className="return-card loyalty-wide"
    >
      <div>
        <h2 className="return-card-title" id="loyalty-cards">
          Clientes com cartão
        </h2>
        <p className="return-card-note">
          {total === 0
            ? "O cartão de cada cliente nasce na primeira visita dela depois de ligar. O selo aparece no dia seguinte."
            : plural(total, "cartão aberto", "cartões abertos")}
        </p>
      </div>
      {cards.length > SHOWN && (
        <input
          aria-label="Buscar cliente com cartão"
          className="input"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar cliente"
          type="search"
          value={query}
        />
      )}
      {query && shown.length === 0 && (
        <p className="return-card-note" role="status">
          Nenhuma cliente com esse nome tem cartão aberto.
        </p>
      )}
      {shown.length > 0 && (
        <CardList cards={all || query ? shown : shown.slice(0, SHOWN)} />
      )}
      {!query && (
        <More all={all} onAll={() => setAll(true)} total={cards.length} />
      )}
    </section>
  );
}

interface ShortcutItem {
  detail: string;
  href: string;
  icon: IconName;
  title: string;
}

const REFERRAL_SHORTCUT: ShortcutItem = {
  detail: "Quem traz uma amiga ganha, e a amiga também",
  href: "/fidelidade/indicacoes",
  icon: "users",
  title: "Indique e ganhe",
};

const APPEARANCE_SHORTCUT: ShortcutItem = {
  detail: "Cartão, página da cliente e foto de capa",
  href: "/fidelidade/aparencia",
  icon: "palette",
  title: "Visual",
};
const RETURN_SHORTCUT: ShortcutItem = {
  detail: "Chame quem está no prazo ou sumiu",
  href: "/retorno",
  icon: "nav-return",
  title: "Retorno de clientes",
};

function Shortcuts({ items }: { items: ShortcutItem[] }) {
  return (
    <nav aria-label="Atalhos da fidelidade" className="return-shortcuts">
      {items.map((item) => (
        <Link className="return-shortcut" href={item.href} key={item.href}>
          <span aria-hidden="true" className="return-shortcut-icon">
            <Icon name={item.icon} />
          </span>
          <span className="return-shortcut-copy">
            <span className="return-shortcut-title">{item.title}</span>
            <span className="return-shortcut-detail">{item.detail}</span>
          </span>
          <Icon className="return-shortcut-chevron" name="chevron-right" />
        </Link>
      ))}
    </nav>
  );
}

/** Sem disparo: quem conta a novidade é ela, se quiser. */
function Announcement({
  rewardName,
  stampsRequired,
}: {
  rewardName: string;
  stampsRequired: number;
}) {
  const { session } = useProductRuntime();
  const text = announcement({
    businessName: session?.businessProfile?.businessName || "nosso espaço",
    rewardName,
    stampsRequired,
  });
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      showToast("Texto copiado.");
    } catch {
      showToast("Não foi possível copiar. Selecione o texto.", "danger");
    }
  }
  return (
    <section
      aria-labelledby="loyalty-post"
      className="return-card loyalty-wide"
    >
      <div>
        <h2 className="return-card-title" id="loyalty-post">
          Conte para as clientes
        </h2>
        <p className="return-card-note">
          Um texto pronto para o status ou o Instagram. A Avenly não manda
          mensagem para todas.
        </p>
      </div>
      <p className="loyalty-post">{text}</p>
      <button
        className="return-link-button loyalty-start"
        onClick={() => void copy()}
        type="button"
      >
        Copiar texto
      </button>
    </section>
  );
}
