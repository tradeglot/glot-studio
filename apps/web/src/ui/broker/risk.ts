// Broker demo, Risk: net client position against the desk's alert level, and margin levels.
import { EXPOSURE } from "../../broker/data";
import { filterClients, marginState, net } from "../../broker/model";
import { t } from "../../i18n";
import { h } from "../dom";
import {
  button,
  card,
  dir,
  note,
  pill,
  signed,
  table,
  type BrokerContext,
  type Render,
} from "./parts";

function bar(value: number, at: number): HTMLElement {
  const share = Math.min(100, (Math.abs(value) / at) * 100);
  return h(
    "div",
    { class: "bk-bar", "data-dir": dir(value), role: "img", "aria-label": `${share.toFixed(0)}%` },
    h("i", { style: `width:${share.toFixed(1)}%` }),
  );
}

function level(ctx: BrokerContext, symbol: string): HTMLElement {
  const current = () => ctx.demo.thresholds.get(symbol)!.toFixed(1);
  const input = h("input", {
    type: "number",
    class: "bk-input bk-lots",
    min: "0.1",
    step: "0.1",
    value: current(),
    "data-level": symbol,
    "aria-label": t("broker.risk.levelOf", { symbol }),
    onchange: () => {
      if (!ctx.demo.setThreshold(symbol, Number(input.value))) input.value = current();
    },
  });
  return input;
}

export const renderRisk: Render = (host, ctx) => {
  const breached = new Set(ctx.demo.breaches().map((e) => e.symbol));
  const low = filterClients("", "margin");
  host.append(
    card(
      t("broker.risk.net"),
      button(t("broker.risk.explain"), () => ctx.ask({ kind: "why" })),
      table(
        t("broker.risk.net"),
        [
          { label: t("broker.col.symbol") },
          { label: t("broker.col.net"), num: true },
          { label: t("broker.risk.share") },
          { label: t("broker.risk.level"), num: true },
          { label: t("broker.col.state") },
        ],
        EXPOSURE.map((e) => [
          e.symbol,
          h("b", { "data-dir": dir(net(e)) }, signed(net(e), 1)),
          bar(net(e), ctx.demo.thresholds.get(e.symbol)!),
          level(ctx, e.symbol),
          breached.has(e.symbol)
            ? pill(t("broker.risk.reached"), "warn")
            : pill(t("broker.risk.under")),
        ]),
      ),
      note(t("broker.risk.note")),
    ),
    card(
      t("broker.risk.margin"),
      button(t("broker.risk.openClients"), () => ctx.go("clients", "margin")),
      table(
        t("broker.risk.margin"),
        [
          { label: t("broker.col.account") },
          { label: t("broker.col.margin"), num: true },
          { label: t("broker.col.state") },
          { label: t("broker.col.action") },
        ],
        low.map((c) => {
          const urgent = marginState(c.margin) === "urgent";
          const sent = ctx.demo.noticed.has(c.account);
          return [
            `#${c.account}`,
            `${c.margin}%`,
            pill(
              t(urgent ? "broker.margin.urgent" : "broker.margin.watch"),
              urgent ? "warn" : "plain",
            ),
            urgent && !sent
              ? button(t("broker.notice.draft"), () =>
                  ctx.ask({ kind: "notice", accounts: [c.account] }),
                )
              : sent
                ? t("broker.clients.noticed")
                : "—",
          ];
        }),
      ),
    ),
  );
};
