// Order lines on the chart: for the
// chart's symbol, each paper position shows its entry (grey), stop (orange dashed) and target
// (blue dashed); each pending order a dotted line at its price. Dragging a stop or target line
// goes through `PaperAccount.modify`, so the same gate as the ticket and the positions table
// decides; a refusal leaves the line where it was and shows the first failing gate line.
import type { GlotChart, PriceLine } from "@glot-studio/chart";
import type { Pending, Position } from "@glot-studio/paper";
import { t } from "../i18n";
import { toast } from "../ui/toast";
import { firstFailure } from "../ui/ticket/gate-box";
import type { RoleSource } from "../ui/trader-rail";
import { fmtPrice } from "./paper-math";
import type { PaperSession } from "./paper-session";

type Field = "sl" | "tp";

/** Lines for the positions and pending orders of `symbol`, labels at the symbol's decimals. */
export function orderLines(
  positions: Position[],
  pending: Pending[],
  symbol: string,
  scale: number,
): PriceLine[] {
  const out: PriceLine[] = [];
  const price = (p: number) => fmtPrice(p, scale);
  for (const p of positions) {
    if (p.symbol !== symbol) continue;
    out.push({
      id: `pos:${p.id}:entry`,
      price: p.entry,
      kind: "entry",
      label: t("trader.lines.entry", { price: price(p.entry) }),
    });
    if (p.sl !== null)
      out.push({
        id: `pos:${p.id}:sl`,
        price: p.sl,
        kind: "stop",
        draggable: true,
        label: t("trader.lines.stop", { price: price(p.sl) }),
      });
    if (p.tp !== null)
      out.push({
        id: `pos:${p.id}:tp`,
        price: p.tp,
        kind: "target",
        draggable: true,
        label: t("trader.lines.target", { price: price(p.tp) }),
      });
  }
  for (const o of pending) {
    if (o.symbol !== symbol) continue;
    out.push({
      id: `ord:${o.id}:price`,
      price: o.price,
      kind: "pending",
      side: o.side === "BUY" ? "buy" : "sell",
      label: t("trader.lines.pending", {
        side: t(o.side === "BUY" ? "trader.buy" : "trader.sell"),
        type: t(`trader.lines.type.${o.type}`),
        price: price(o.price),
      }),
    });
  }
  return out;
}

/** The order id and level a draggable line edits, from its id (`pos:12:sl`). */
export function lineTarget(id: string): { id: number; field: Field } | null {
  const m = /^pos:(\d+):(sl|tp)$/.exec(id);
  return m ? { id: Number(m[1]), field: m[2] as Field } : null;
}

/** More lines for the chart's symbol (price alert levels, the draft) and when they change. */
export interface ExtraLines {
  lines: () => PriceLine[];
  subscribe: (fn: () => void) => void;
  /** A dragged line of its own was let go at `price`; false when the line is not its own. */
  drop?: (id: string, price: number) => boolean;
}

/** Keeps the chart's price lines in step with the paper account and `extras`. */
export function mountChartLines(
  chart: GlotChart,
  session: PaperSession,
  roles: RoleSource,
  extras: readonly ExtraLines[] = [],
  /** False while one of the person's own accounts is in use: paper orders are then not drawn. */
  paper: () => boolean = () => true,
): void {
  const render = () => {
    const symbol = session.ticketSymbol;
    if (roles.role() !== "trader" || !symbol) return chart.priceLines.set([]);
    const st = session.account.state();
    const own = paper() ? orderLines(st.positions, st.pending, symbol, session.scale(symbol)) : [];
    chart.priceLines.set([...own, ...extras.flatMap((e) => e.lines())]);
  };
  for (const e of extras) e.subscribe(render);
  chart.priceLines.onDrop = (line, at) => {
    const target = lineTarget(line.id);
    if (!target) return void extras.some((e) => e.drop?.(line.id, at));
    const pos = session.account.state().positions.find((p) => p.id === target.id);
    if (!pos) return;
    const scale = session.scale(pos.symbol);
    const value = Number(at.toFixed(scale));
    const r = session.account.modify(target.id, { [target.field]: value });
    if (!r.ok) {
      const why = r.gate ? firstFailure(r.gate, scale) : null;
      toast(why ?? t("trader.lines.refused"), "problem");
      render(); // the line goes back to the level the account still holds
    }
  };
  session.subscribe(render);
  roles.onChange(render);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") chart.priceLines.cancel();
  });
  render();
}
