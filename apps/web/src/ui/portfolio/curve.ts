// Equity curve of the Portfolio overview (C18): one point per day plus now, as an SVG line that
// stretches to its card. Lines only, in the accent color; no fills that read as gains.
import { formatDecimal } from "../../backtest/format";
import { t } from "../../i18n";
import type { CurvePoint } from "../../trader/stats";

const NS = "http://www.w3.org/2000/svg";
const W = 720;
const H = 240;
const PAD = 8;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

/** Point coordinates in the viewBox; a single value draws a flat line across. */
export function curveCoords(values: readonly number[]): [number, number][] {
  if (!values.length) return [];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const list = values.length === 1 ? [values[0]!, values[0]!] : values;
  const step = (W - PAD * 2) / (list.length - 1);
  return list.map((v, i) => [
    Math.round((PAD + i * step) * 10) / 10,
    Math.round((hi === lo ? H / 2 : PAD + ((hi - v) / span) * (H - PAD * 2)) * 10) / 10,
  ]);
}

/** The curve as an image with a text alternative naming the first and last values. */
export function curveSvg(points: readonly CurvePoint[]): SVGSVGElement {
  const values = points.map((p) => p.equity);
  const first = formatDecimal((values[0] ?? 0).toFixed(2), 2);
  const last = formatDecimal((values.at(-1) ?? 0).toFixed(2), 2);
  const root = svg("svg", {
    class: "pf-curve-svg",
    viewBox: `0 0 ${W} ${H}`,
    preserveAspectRatio: "none",
    role: "img",
    "aria-label": t("portfolio.curve.alt", { n: points.length, first, last }),
  });
  for (const f of [0.25, 0.5, 0.75])
    root.append(
      svg("line", {
        class: "pf-curve-grid",
        x1: "0",
        x2: String(W),
        y1: `${H * f}`,
        y2: `${H * f}`,
      }),
    );
  const coords = curveCoords(values);
  root.append(
    svg("polyline", {
      class: "pf-curve-line",
      points: coords.map(([x, y]) => `${x},${y}`).join(" "),
      "vector-effect": "non-scaling-stroke",
    }),
  );
  return root;
}
