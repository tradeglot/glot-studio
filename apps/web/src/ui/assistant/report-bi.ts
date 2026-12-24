// BI blocks of an analysis report card (`trader/answer-report-bi.ts`): the bias gauge, the
// timeframe table, the trade plan, scenarios, pair facts and the market overview tiles. Labels
// come from the hub in the app's language and are set as text. Buy/up is blue, sell/down is
// orange through `--tg-*` tokens (`styles/report-bi.css`). A plan is a described idea: no button
// here drafts or sends an order.
import type { BiBlock, Tone } from "../../trader/answer-report-bi";
import { h } from "../dom";

const NS = "http://www.w3.org/2000/svg";
function svg(tag: string, attrs: Record<string, string | number>): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}
const r1 = (v: number): number => Math.round(v * 10) / 10;
const signed = (n: number): string => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}`;
const toneAttr = (t: Tone): string | undefined => t ?? undefined;

/** A bar from the middle: right and blue for a positive score, left and orange for a negative. */
function midBar(score: number, full: number): HTMLElement {
  const w = Math.min(50, (Math.abs(score) / full) * 50);
  const fill = h("b", { "data-tone": score >= 0 ? "up" : "down" });
  fill.style.width = `${w}%`;
  fill.style.left = score >= 0 ? "50%" : `${50 - w}%`;
  return h("i", { class: "abi-bar", "aria-hidden": "true" }, fill);
}

function gauge(b: Extract<BiBlock, { type: "gauge" }>): HTMLElement {
  const ang = Math.PI * (1 - (b.score + 100) / 200);
  const dial = svg("svg", { viewBox: "0 0 140 76", class: "abi-dial", "aria-hidden": "true" });
  dial.append(svg("path", { d: "M16 66 A54 54 0 0 1 124 66", class: "abi-arc" }));
  for (const [from, to, cls] of [
    [0, 0.4, "down"],
    [0.4, 0.6, "flat"],
    [0.6, 1, "up"],
  ] as const) {
    const a0 = Math.PI * (1 - from);
    const a1 = Math.PI * (1 - to);
    const p = (a: number): string => `${r1(70 + 54 * Math.cos(a))} ${r1(66 - 54 * Math.sin(a))}`;
    dial.append(
      svg("path", { d: `M${p(a0)} A54 54 0 0 1 ${p(a1)}`, class: `abi-arc abi-arc-${cls}` }),
    );
  }
  dial.append(
    svg("line", {
      x1: 70,
      y1: 66,
      x2: r1(70 + 46 * Math.cos(ang)),
      y2: r1(66 - 46 * Math.sin(ang)),
      class: "abi-needle",
    }),
  );
  dial.append(svg("circle", { cx: 70, cy: 66, r: 4, class: "abi-hub" }));
  return h(
    "section",
    { class: "areport-sec abi-gauge", "aria-label": `${b.title}: ${b.verdict} ${signed(b.score)}` },
    h("h3", {}, b.timeframe ? `${b.title} · ${b.timeframe}` : b.title),
    h(
      "div",
      { class: "abi-g" },
      h(
        "div",
        { class: "abi-g-dial" },
        dial,
        h("strong", { "data-tone": toneAttr(b.tone) }, signed(b.score)),
        h("span", { "data-tone": toneAttr(b.tone) }, b.verdict),
        h("small", {}, b.note),
      ),
      h(
        "div",
        { class: "abi-parts" },
        ...b.parts.map((p) =>
          h(
            "div",
            { class: "abi-part" },
            h("span", {}, p.label),
            midBar(p.score, 25),
            h(
              "em",
              { "data-tone": p.score > 0 ? "up" : p.score < 0 ? "down" : undefined },
              signed(p.score),
            ),
          ),
        ),
      ),
    ),
  );
}

function mtf(b: Extract<BiBlock, { type: "mtf" }>): HTMLElement {
  return h(
    "section",
    { class: "areport-sec" },
    h("h3", {}, b.title),
    h(
      "div",
      { class: "abi-mtf", role: "table" },
      h(
        "div",
        { class: "abi-row abi-head", role: "row" },
        ...b.columns.map((c) => h("span", { role: "columnheader" }, c)),
      ),
      ...b.rows.map((r) =>
        h(
          "div",
          { class: "abi-row", role: "row" },
          h("strong", { role: "cell" }, r.tf),
          h(
            "span",
            { role: "cell", "data-tone": toneAttr(r.tone) },
            `${r.tone === "up" ? "▲" : r.tone === "down" ? "▼" : "◆"} ${r.trend}`,
          ),
          h("span", { role: "cell", title: signed(r.score) }, midBar(r.score, 100)),
          h("em", { role: "cell" }, r.rsi),
          h("small", { role: "cell" }, r.structure),
        ),
      ),
    ),
  );
}

function plan(b: Extract<BiBlock, { type: "plan" }>): HTMLElement {
  return h(
    "section",
    { class: "areport-sec abi-plan", "data-side": b.side.toLowerCase() },
    h("h3", {}, b.title),
    h(
      "div",
      { class: "abi-ph" },
      h("span", { class: "abi-side" }, b.sideLabel),
      b.rr ? h("span", { class: "abi-rr" }, `R:R ${b.rr}`) : "",
    ),
    b.reason ? h("p", { class: "abi-reason" }, b.reason) : "",
    h(
      "div",
      { class: "abi-pg" },
      ...b.rows.map((r) =>
        h(
          "div",
          {},
          h("small", {}, r.label),
          h("strong", { "data-tone": toneAttr(r.tone) }, r.value),
        ),
      ),
    ),
    h("p", { class: "abi-note" }, b.note),
  );
}

function scenarios(b: Extract<BiBlock, { type: "scenarios" }>): HTMLElement {
  return h(
    "section",
    { class: "areport-sec" },
    h("h3", {}, b.title),
    h(
      "div",
      { class: "abi-sc" },
      ...b.items.map((s) =>
        h(
          "div",
          { class: "abi-s", "data-tone": toneAttr(s.tone) },
          h("strong", {}, s.title),
          h("span", {}, s.when),
          s.target ? h("em", {}, `→ ${s.target}`) : "",
        ),
      ),
    ),
  );
}

function facts(b: Extract<BiBlock, { type: "facts" }>): HTMLElement {
  const dl = h("dl", { class: "abi-facts" });
  for (const i of b.items) dl.append(h("dt", {}, i.label), h("dd", {}, i.value));
  return h("section", { class: "areport-sec" }, h("h3", {}, b.title), dl);
}

function spark(vals: number[], tone: Tone): SVGElement | "" {
  if (vals.length < 2) return "";
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const pts = vals
    .map(
      (v, i) => `${r1((i / (vals.length - 1)) * 100)},${r1(28 - ((v - lo) / (hi - lo || 1)) * 28)}`,
    )
    .join(" ");
  const e = svg("svg", {
    viewBox: "0 0 100 28",
    preserveAspectRatio: "none",
    class: "abi-spark",
    "aria-hidden": "true",
  });
  if (tone) e.setAttribute("data-tone", tone);
  e.append(svg("polyline", { points: pts }));
  return e;
}

function tiles(b: Extract<BiBlock, { type: "tiles" }>): HTMLElement {
  return h(
    "section",
    { class: "areport-sec", "aria-label": b.title },
    h(
      "div",
      { class: "abi-tiles" },
      ...b.items.map((x) =>
        h(
          "div",
          { class: "abi-tile" },
          h(
            "div",
            { class: "abi-th" },
            h("strong", {}, x.symbol),
            h("em", { "data-tone": toneAttr(x.tone) }, x.change),
          ),
          h("strong", { class: "abi-px" }, x.price),
          spark(x.spark, x.tone),
          h(
            "span",
            { class: "abi-chip", "data-tone": toneAttr(x.tone) },
            x.score === null ? x.verdict : `${x.verdict} ${signed(x.score)}`,
          ),
        ),
      ),
    ),
  );
}

/** A BI block's element. */
export function biSection(b: BiBlock): HTMLElement {
  switch (b.type) {
    case "gauge":
      return gauge(b);
    case "mtf":
      return mtf(b);
    case "plan":
      return plan(b);
    case "scenarios":
      return scenarios(b);
    case "facts":
      return facts(b);
    case "tiles":
      return tiles(b);
  }
}
