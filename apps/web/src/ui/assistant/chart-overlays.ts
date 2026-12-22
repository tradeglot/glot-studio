// Drawings of an analysis playbook on the report card's technical chart (`tech-chart.ts`): the
// regression trend channel (drawn on into the empty bars ahead), the plan's entry zone, stop and
// targets with their labels kept apart, and the projected path as a dashed arrow. A picture of a
// described idea, not an order. Classes are styled in `styles/report-bi.css`.
import type { ChartExtras } from "../../trader/answer-report-bi";

const NS = "http://www.w3.org/2000/svg";
function el(tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}
const r1 = (v: number): number => Math.round(v * 10) / 10;

export interface Frame {
  n: number;
  x: (i: number) => number;
  y: (p: number) => number;
  xEnd: number;
  last: number;
  fmt: (p: number) => string;
  height: number;
}

/** Prices the drawings need inside the chart's range. */
export function overlayPrices(e: ChartExtras | undefined): number[] {
  if (!e) return [];
  const out: number[] = [];
  const ch = e.channel;
  if (ch) {
    const step = (ch.mid[1] - ch.mid[0]) / Math.max(1, ch.bars - 1);
    const end = ch.mid[1] + step * e.ahead;
    out.push(
      ch.mid[0] + ch.width / 2,
      ch.mid[0] - ch.width / 2,
      end + ch.width / 2,
      end - ch.width / 2,
    );
  }
  if (e.plan) out.push(...e.plan.zone, e.plan.sl, ...e.plan.tp);
  for (const p of e.path) out.push(p[1]);
  return out.filter(Number.isFinite);
}

/** Channel and entry zone, drawn under the candles. */
export function drawUnder(svg: SVGElement, e: ChartExtras, f: Frame): void {
  const ch = e.channel;
  if (ch) {
    const bars = Math.min(ch.bars, f.n);
    const i0 = f.n - bars;
    const end = f.n - 1 + e.ahead;
    const step = (ch.mid[1] - ch.mid[0]) / Math.max(1, bars - 1);
    const at = (i: number): number => ch.mid[0] + step * (i - i0);
    const hw = ch.width / 2;
    const pt = (i: number, d: number): string => `${r1(f.x(i))},${r1(f.y(at(i) + d))}`;
    svg.append(
      el("polygon", {
        class: "abi-chf",
        points: `${pt(i0, hw)} ${pt(end, hw)} ${pt(end, -hw)} ${pt(i0, -hw)}`,
      }),
    );
    for (const d of [hw, -hw])
      svg.append(el("polyline", { class: "abi-chb", points: `${pt(i0, d)} ${pt(end, d)}` }));
    svg.append(el("polyline", { class: "abi-chm", points: `${pt(i0, 0)} ${pt(end, 0)}` }));
  }
  if (e.plan) {
    const x0 = f.x(f.n - 6);
    const [a, b] = e.plan.zone;
    const top = f.y(Math.max(a, b));
    svg.append(
      el("rect", {
        class: `abi-zone abi-zone-${e.plan.side.toLowerCase()}`,
        x: r1(x0),
        y: r1(top),
        width: r1(f.xEnd - x0),
        height: r1(Math.max(5, Math.abs(f.y(a) - f.y(b)))),
      }),
    );
  }
}

/** Stop, targets and the projected path, drawn over the candles; returns the last price label's y. */
export function drawOver(svg: SVGElement, e: ChartExtras, f: Frame): number {
  let lastY = f.y(f.last);
  if (e.plan) {
    const x0 = f.x(f.n - 6);
    const marks = [
      { price: e.plan.sl, cls: "abi-sl", label: "SL" },
      ...e.plan.tp.map((p, k) => ({ price: p, cls: "abi-tp", label: `TP${k + 1}` })),
    ].map((m) => ({ ...m, ly: f.y(m.price) }));
    // Labels at least 11 px apart, the last price's label included (its place is returned).
    const all = [{ ly: f.y(f.last), last: true }, ...marks].sort((p, q) => p.ly - q.ly);
    for (let i = 1; i < all.length; i++) all[i]!.ly = Math.max(all[i]!.ly, all[i - 1]!.ly + 11);
    const over = all.at(-1)!.ly - (f.height - 3);
    if (over > 0) for (const m of all) m.ly -= over;
    lastY = all.find((m) => "last" in m)!.ly;
    for (const m of marks) {
      const g = el("g", { class: m.cls });
      g.append(el("line", { x1: r1(x0), x2: f.xEnd, y1: r1(f.y(m.price)), y2: r1(f.y(m.price)) }));
      g.append(el("text", { x: f.xEnd + 4, y: r1(m.ly + 3) }, `${m.label} ${f.fmt(m.price)}`));
      svg.append(g);
    }
  }
  if (e.path.length > 1) {
    const side = e.plan?.side === "SELL" ? "sell" : "buy";
    const defs = el("defs", {});
    const marker = el("marker", {
      id: "abi-arrow",
      viewBox: "0 0 10 10",
      refX: 8,
      refY: 5,
      markerWidth: 6,
      markerHeight: 6,
      orient: "auto-start-reverse",
    });
    marker.append(el("path", { d: "M0 0 L10 5 L0 10 z", class: "abi-arrow" }));
    defs.append(marker);
    svg.append(defs);
    const pts = e.path.map(([k, p]) => `${r1(f.x(f.n - 1 + k))},${r1(f.y(p))}`).join(" ");
    svg.append(
      el("polyline", {
        class: `abi-path abi-path-${side}`,
        points: pts,
        "marker-end": "url(#abi-arrow)",
      }),
    );
  }
  if (e.ahead) {
    const xn = r1(f.x(f.n - 0.5));
    svg.append(el("line", { class: "abi-now", x1: xn, x2: xn, y1: 0, y2: f.height }));
  }
  return lastY;
}
