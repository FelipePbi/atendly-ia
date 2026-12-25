"use client";

import { CustomerForm } from "./CustomerForm";
import { CustomerList } from "./CustomerList";
import { CustomerProfile } from "./CustomerProfile";

type ProductCustomersProps = {
  customerId?: string;
  initialName?: string;
  initialPhone?: string;
  initialTab?: string;
  returnTo?: string;
  scenario?: "detail" | "list" | "new";
};

export function ProductCustomersScreen(props: ProductCustomersProps) {
  const scenario = props.scenario ?? "list";
  if (scenario === "detail") {
    return (
      <CustomerProfile
        customerId={props.customerId}
        initialTab={props.initialTab}
        returnTo={props.returnTo}
      />
    );
  }
  if (scenario === "new") {
    // A chave refaz o formulário quando outra busca pede outro cadastro com a
    // tela já aberta (lista ao lado).
    return (
      <CustomerForm
        initialName={props.initialName}
        initialPhone={props.initialPhone}
        key={`${props.initialName ?? ""}|${props.initialPhone ?? ""}`}
      />
    );
  }
  return <CustomerList />;
}
