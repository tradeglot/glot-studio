// Risk gate box of the order ticket (C07 item 4): one line per gate line of `checkDraft`, a check
// mark in teal or a cross in orange, and the limit on the right. The package gives each line a key,
// a reason code and numbers; the words come from `trader.gate.*` in en/vi.
import type { GateLine, GateResult } from "@glot-studio/paper";
import { t, type MessageKey } from "../../i18n";
import { fmtPrice } from "../../trader/paper-math";
import { h } from "../dom";

export interface LineText {
  text: string;
  limit: string;
}

const pct = (x: number | undefined, d = 2) =>
  (x ?? 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const lots = (x: number | undefined) => pct(x, 2);

/** Lines that carry no news for an ordinary market order are left out of the box. */
export function shownInBox(l: GateLine): boolean {
  return !(
    l.ok &&
    (l.reason === "market" ||
      (l.key === "target" && l.reason === "notSet") ||
      (l.key === "drawdown" && l.reason === "notSet"))
  );
}

/** Words for one gate line. `scale` is the decimals of the symbol's prices. */
export function gateLineText(l: GateLine, scale: number): LineText {
  const v = l.values;
  const price = (x: number | undefined) => fmtPrice(x ?? null, scale);
  if (l.reason === "viewOnly" || l.reason === "noPrice")
    return { text: t(`trader.gate.${l.reason}`), limit: "" };
  const key = `trader.gate.${l.key}.${l.reason}` as MessageKey;
  switch (l.key) {
    case "risk":
      return {
        text: t(key, { pct: pct(v.riskPct) }),
        limit: t(l.ok ? "trader.gate.within" : "trader.gate.limit", {
          max: `${pct(v.maxRiskPct)}%`,
        }),
      };
    case "stop":
      return { text: t(key), limit: v.sl === undefined ? "" : price(v.sl) };
    case "dayLoss":
      return {
        text: t(key, { pct: pct(v.lossPct, 1) }),
        limit: t(l.ok ? "trader.gate.within" : "trader.gate.limit", {
          max: `${pct(v.dailyLossPct, 1)}%`,
        }),
      };
    case "drawdown":
      return {
        text: t(key, { pct: pct(v.ddPct, 1) }),
        limit:
          l.reason === "notSet"
            ? ""
            : t(l.ok ? "trader.gate.within" : "trader.gate.limit", {
                max: `${pct(v.pauseDrawdownPct, 1)}%`,
              }),
      };
    case "lots":
      return {
        text: t(key, { lots: lots(v.lots) }),
        limit: t(l.ok ? "trader.gate.within" : "trader.gate.limit", {
          max: t("trader.gate.lotsUnit", { n: lots(v.maxLots) }),
        }),
      };
    case "openCount":
      return {
        text: t(key, { n: v.open ?? 0 }),
        limit: t(l.ok ? "trader.gate.below" : "trader.gate.limit", { max: v.maxOpen ?? 0 }),
      };
    case "target":
      return { text: t(key), limit: v.tp === undefined ? "" : price(v.tp) };
    case "pendingPrice":
      return {
        text: t(key),
        limit: v.current === undefined ? "" : t("trader.gate.now", { price: price(v.current) }),
      };
  }
}

/**
 * The first failing line in words, for the disabled send button and refusals. "Risk unknown
 * without a stop" gives way to the stop line, which says what to do.
 */
export function firstFailure(gate: GateResult, scale: number): string | null {
  const bad =
    gate.lines.find((l) => !l.ok && l.reason !== "noStop") ?? gate.lines.find((l) => !l.ok);
  return bad ? gateLineText(bad, scale).text : null;
}

export class GateBox {
  readonly el = h("div", {
    class: "gate-box",
    role: "group",
    "aria-label": t("trader.gate.title"),
  });
  private readonly list = h("ul", { class: "gate-lines" });

  constructor() {
    this.el.append(h("div", { class: "gate-title" }, t("trader.gate.title")), this.list);
  }

  render(gate: GateResult | null, scale: number): void {
    if (!gate) {
      this.list.replaceChildren();
      return;
    }
    const rows = gate.lines.filter(shownInBox).map((l) => {
      const { text, limit } = gateLineText(l, scale);
      return h(
        "li",
        { class: "gate-line", "data-key": l.key, "data-ok": String(l.ok) },
        h("span", { class: "gate-mark", "aria-hidden": "true" }, l.ok ? "✓" : "✕"),
        h("span", { class: "sr-only" }, t(l.ok ? "trader.gate.pass" : "trader.gate.fail")),
        h("span", { class: "gate-text" }, text),
        h("span", { class: "gate-limit" }, limit),
      );
    });
    this.list.replaceChildren(...rows);
    this.el.dataset.ok = String(gate.ok);
  }
}
