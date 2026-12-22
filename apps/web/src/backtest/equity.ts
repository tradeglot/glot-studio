// Equity and drawdown chart of a backtest report (design §4.6.3 "Equity and drawdown"): the
// closed-trade profit/loss added up in exit order, with the drawdown from its running peak below
// it and the out-of-sample part shaded. Built from `trades`, so it needs no extra report field.
import { t } from "../i18n";
import { formatMoney, formatTime } from "./format";
import type { GlotReport } from "./report";

export interface EquityPoint {
  time: number;
  equity: number;
  drawdown: number;
}

/** Cumulative closed P/L and drawdown (≤ 0) after each trade, from a zero start at `from`. */
export function equityCurve(r: GlotReport): EquityPoint[] {
  const out: EquityPoint[] = [{ time: r.data.from, equity: 0, drawdown: 0 }];
  let equity = 0;
  let peak = 0;
  const trades = [...r.trades].sort((a, b) => a.exit_time - b.exit_time);
  for (const tr of trades) {
    equity += Number(tr.pnl.amount) || 0;
    peak = Math.max(peak, equity);
    out.push({ time: tr.exit_time, equity, drawdown: equity - peak });
  }
  return out;
}

const NS = "http://www.w3.org/2000/svg";
const W = 720;
const EQ_H = 150;
const DD_H = 60;
const GAP = 14;
const PAD = 4;

function el(tag: string, attrs: Record<string, string | number>): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

export function equityChart(r: GlotReport): Element | null {
  if (r.trades.length === 0) return null;
  const pts = equityCurve(r);
  const currency = r.trades[0]!.pnl.currency;
  const t0 = r.data.from;
  const t1 = Math.max(r.data.to, pts[pts.length - 1]!.time);
  const x = (time: number) => PAD + ((time - t0) / Math.max(1, t1 - t0)) * (W - 2 * PAD);
  const eqMin = Math.min(0, ...pts.map((p) => p.equity));
  const eqMax = Math.max(0, ...pts.map((p) => p.equity));
  const yEq = (v: number) => PAD + ((eqMax - v) / Math.max(1e-9, eqMax - eqMin)) * (EQ_H - 2 * PAD);
  const ddMin = Math.min(...pts.map((p) => p.drawdown));
  const ddTop = EQ_H + GAP;
  const yDd = (v: number) => ddTop + (ddMin < 0 ? (v / ddMin) * (DD_H - PAD) : 0);
  // Steps: equity holds its value until the next trade closes.
  const step = (y: (p: EquityPoint) => number) =>
    pts.map((p, k) => (k === 0 ? `M${x(p.time)},${y(p)}` : `H${x(p.time)}V${y(p)}`)).join("") +
    `H${x(t1)}`;
  const svg = el("svg", {
    viewBox: `0 0 ${W} ${EQ_H + GAP + DD_H}`,
    class: "equity-chart",
    role: "img",
    "aria-label": t("report.equityLabel"),
  });
  const oos = r.segments.outOfSample;
  if (oos.to > oos.from) {
    svg.append(
      el("rect", {
        class: "equity-oos",
        x: x(oos.from),
        y: 0,
        width: Math.max(0, x(oos.to) - x(oos.from)),
        height: EQ_H + GAP + DD_H,
      }),
    );
  }
  svg.append(
    el("line", { class: "equity-zero", x1: PAD, x2: W - PAD, y1: yEq(0), y2: yEq(0) }),
    el("path", { class: "equity-line", d: step((p) => yEq(p.equity)) }),
    el("path", {
      class: "equity-dd",
      d: `${step((p) => yDd(p.drawdown))}V${ddTop}H${x(t0)}Z`,
    }),
  );
  const last = pts[pts.length - 1]!;
  const caption = document.createElement("figcaption");
  caption.className = "muted";
  caption.textContent = t("report.equityCaption", {
    net: formatMoney(String(last.equity.toFixed(2)), currency),
    dd: formatMoney(String((-ddMin).toFixed(2)), currency),
    from: formatTime(t0),
    to: formatTime(t1),
  });
  const fig = document.createElement("figure");
  fig.className = "equity";
  const title = document.createElement("h4");
  title.textContent = t("report.equityTitle");
  fig.append(title, svg, caption);
  return fig;
}
