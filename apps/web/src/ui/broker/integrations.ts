// Broker demo, Integrations: the steps from evaluation to orders, and which data goes where.
import { t, type MessageKey } from "../../i18n";
import { h } from "../dom";
import { card, note, pill, table, type Render } from "./parts";

type State = "done" | "slow" | "todo";
const STEPS: readonly { id: string; state: State }[] = [
  { id: "evaluate", state: "done" },
  { id: "bridge", state: "done" },
  { id: "map", state: "done" },
  { id: "feed", state: "slow" },
  { id: "orders", state: "todo" },
];
const DATA = ["prices", "clients", "orders", "money"] as const;

export const renderIntegrations: Render = (host) => {
  host.append(
    card(
      t("broker.int.steps"),
      null,
      h(
        "ol",
        { class: "bk-steps" },
        ...STEPS.map((s) =>
          h(
            "li",
            { "data-state": s.state },
            h(
              "div",
              {},
              h("b", {}, t(`broker.int.${s.id}` as MessageKey)),
              h("p", {}, t(`broker.int.${s.id}.text` as MessageKey)),
            ),
            pill(t(`broker.int.state.${s.state}`), s.state === "slow" ? "warn" : "plain"),
          ),
        ),
      ),
      note(t("broker.int.planned")),
    ),
    card(
      t("broker.int.data"),
      null,
      table(
        t("broker.int.data"),
        [
          { label: t("broker.int.what") },
          { label: t("broker.int.broker") },
          { label: t("broker.int.tradeglot") },
        ],
        DATA.map((d) => [
          t(`broker.int.data.${d}`),
          t(`broker.int.data.${d}.broker`),
          t(`broker.int.data.${d}.tradeglot`),
        ]),
      ),
    ),
  );
};
