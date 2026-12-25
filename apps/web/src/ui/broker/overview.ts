// Broker demo, Overview: tiles, net position per symbol, what needs a person, compliance.
import { CLIENTS, EXPOSURE, TOTALS } from "../../broker/data";
import { net } from "../../broker/model";
import { t } from "../../i18n";
import { h } from "../dom";
import { button, card, dir, note, signed, table, type BrokerContext, type Render } from "./parts";

function tile(label: string, value: string, sub: string, warn = false): HTMLElement {
  return h(
    "div",
    { class: "bk-tile" },
    h("div", { class: "bk-tile-label" }, label),
    h("div", { class: "bk-tile-value", "data-warn": warn ? "true" : null }, value),
    h("div", { class: "bk-tile-sub" }, sub),
  );
}

export function exposureTable(): HTMLElement {
  return table(
    t("broker.net.title"),
    [
      { label: t("broker.col.symbol") },
      { label: t("broker.col.buy"), num: true },
      { label: t("broker.col.sell"), num: true },
      { label: t("broker.col.net"), num: true },
      { label: t("broker.col.move"), num: true },
    ],
    EXPOSURE.map((e) => [
      e.symbol,
      e.buy.toFixed(1),
      e.sell.toFixed(1),
      h("b", { "data-dir": dir(net(e)) }, signed(net(e), 1)),
      `${e.move.toFixed(2)}%`,
    ]),
  );
}

function todo(ctx: BrokerContext): HTMLElement {
  const row = (text: string, urgent: boolean, action: HTMLElement) =>
    h("li", { "data-urgent": urgent ? "true" : null }, h("span", {}, text), action);
  const pending = CLIENTS.filter((c) => c.verified === "pending").length;
  return h(
    "ul",
    { class: "bk-todo" },
    ...ctx.demo.marginCalls().map((c) =>
      row(
        t("broker.todo.margin", { account: c.account, level: c.margin! }),
        true,
        button(t("broker.notice.draft"), () => ctx.ask({ kind: "notice", accounts: [c.account] })),
      ),
    ),
    ...ctx.demo.breaches().map((e) =>
      row(
        t("broker.todo.net", {
          symbol: e.symbol,
          net: signed(net(e), 1),
          at: ctx.demo.thresholds.get(e.symbol)!.toFixed(1),
        }),
        true,
        button(t("broker.todo.openRisk"), () => ctx.go("risk")),
      ),
    ),
    row(
      t("broker.todo.verify", { n: pending }),
      false,
      button(t("broker.todo.openQueue"), () => ctx.go("clients", "verify")),
    ),
    row(
      t("broker.todo.feed"),
      false,
      button(t("broker.todo.openFeed"), () => ctx.go("integrations")),
    ),
  );
}

export const renderOverview: Render = (host, ctx) => {
  const calls = ctx.demo.marginCalls().length;
  host.append(
    h(
      "div",
      { class: "bk-tiles" },
      tile(
        t("broker.tile.active"),
        TOTALS.activeToday.toLocaleString("en-US"),
        t("broker.tile.active.sub", { change: signed(TOTALS.activeChange, 1) }),
      ),
      tile(
        t("broker.tile.margin"),
        `${TOTALS.marginUsed}%`,
        t("broker.tile.margin.sub", { at: TOTALS.marginAlert }),
      ),
      tile(
        t("broker.tile.calls"),
        String(calls),
        t(calls ? "broker.tile.calls.sub" : "broker.tile.calls.none"),
        calls > 0,
      ),
      tile(t("broker.tile.servers"), "3/3", t("broker.tile.servers.sub")),
    ),
    h(
      "div",
      { class: "bk-two" },
      card(t("broker.net.title"), null, exposureTable(), note(t("broker.net.note"))),
      card(t("broker.todo.title"), null, todo(ctx)),
    ),
    card(
      t("broker.compliance.title"),
      button(t("broker.compliance.open"), () => ctx.go("reports")),
      h(
        "ul",
        { class: "bk-checks" },
        h("li", {}, `✓ ${t("broker.compliance.daily")}`),
        h("li", {}, `✓ ${t("broker.compliance.audit")}`),
        h("li", { "data-warn": "true" }, `! ${t("broker.compliance.country")}`),
      ),
    ),
  );
};
