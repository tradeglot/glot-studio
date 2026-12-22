// Technical chart of a report card: the candles the hub's analysis read, SMA 20 and 50, support and
// resistance and the last price, drawn once as SVG (a snapshot of what the answer is based on).
// Colors come from `--tg-*` tokens in `styles/report-chart.css`.
import { t } from "../../i18n";
import type { ChartBlock } from "../../trader/answer-report";
import { h } from "../dom";
import { drawOver, drawUnder, overlayPrices, type Frame } from "./chart-overlays";

const NS = "http://www.w3.org/2000/svg";
const W = 480;
const H = 200;
const PAD_R = 64;

function el(tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** The chart, or null when the block holds fewer than 10 candles. */
export function techChart(b: ChartBlock): HTMLElement | null {
  const bars = b.candles;
  if (bars.length < 10) return null;
  let lo = Math.min(...bars.map((r) => r[3]));
  let hi = Math.max(...bars.map((r) => r[2]));
  for (const p of [...b.levels.map((l) => l.price), ...overlayPrices(b.extras)]) {
    lo = Math.min(lo, p);
    hi = Math.max(hi, p);
  }
  const ex = b.extras;
  const ahead = ex?.ahead ?? 0;
  const padR = ex?.plan ? PAD_R + 22 : PAD_R;
  const pad = (hi - lo) * 0.06 || Math.abs(hi) * 0.001 || 1;
  lo -= pad;
  hi += pad;
  const y = (p: number): number => r1(((hi - p) / (hi - lo)) * H);
  const cw = (W - padR) / (bars.length + ahead);
  const x = (i: number): number => r1(i * cw + cw / 2);
  const dp = hi > 1000 ? 2 : hi > 10 ? 3 : hi > 0.01 ? 5 : 8;
  const fmt = (p: number): string =>
    p.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "tchart-svg", role: "img" });
  svg.setAttribute("aria-label", `${b.symbol} ${b.tf}`);
  const hline = (price: number, cls: string, labelY = y(price)): void => {
    const g = el("g", { class: cls });
    g.append(el("line", { x1: 0, x2: W - padR, y1: y(price), y2: y(price) }));
    g.append(el("text", { x: W - padR + 4, y: labelY + 3 }, fmt(price)));
    svg.append(g);
  };
  const frame: Frame = {
    n: bars.length,
    x,
    y,
    xEnd: W - padR,
    last: bars.at(-1)![4],
    fmt,
    height: H,
  };
  if (ex) drawUnder(svg, ex, frame);
  const LEVEL_CLASS = { support: "tchart-sup", resistance: "tchart-res", other: "tchart-other" };
  for (const l of b.levels) hline(l.price, LEVEL_CLASS[l.kind]);
  bars.forEach((r, i) => {
    const up = r[4] >= r[1];
    const top = y(Math.max(r[1], r[4]));
    const g = el("g", { class: up ? "tchart-up" : "tchart-down" });
    g.append(el("line", { x1: x(i), x2: x(i), y1: y(r[2]), y2: y(r[3]) }));
    const height = Math.max(1, y(Math.min(r[1], r[4])) - top);
    g.append(el("rect", { x: r1(x(i) - cw * 0.35), y: top, width: r1(cw * 0.7), height }));
    svg.append(g);
  });
  b.lines.forEach((ln, k) => {
    const pts = ln.values
      .slice(0, bars.length)
      .flatMap((v, i) => (v === null ? [] : [`${x(i)},${y(v)}`]));
    if (pts.length > 1)
      svg.append(el("polyline", { class: `tchart-ma tchart-ma${k}`, points: pts.join(" ") }));
  });
  const lastY = ex ? drawOver(svg, ex, frame) : y(bars.at(-1)![4]);
  hline(bars.at(-1)![4], "tchart-last", lastY);
  const legend = h(
    "div",
    { class: "tchart-legend" },
    h("span", {}, `${b.symbol} · ${b.tf}`),
    ...b.lines.map((ln, k) => h("span", { class: `tchart-key tchart-ma${k}` }, ln.name)),
    ex?.channel
      ? h("span", { class: "tchart-key abi-key-channel" }, t("assistant.report.channel"))
      : "",
    ex?.plan ? h("span", { class: "tchart-key abi-key-zone" }, t("assistant.report.zone")) : "",
    h("span", { class: "tchart-key tchart-sup" }, t("assistant.report.support")),
    h("span", { class: "tchart-key tchart-res" }, t("assistant.report.resistance")),
  );
  const box = h("figure", { class: "tchart" });
  box.append(svg, legend);
  return box;
}
