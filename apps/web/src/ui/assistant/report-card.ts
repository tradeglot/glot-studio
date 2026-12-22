// A report card under a chat reply, like Claude's artifacts (`trader/answer-report.ts`): title, key
// numbers and the technical chart (`tech-chart.ts`; a live chart when the hub sent no candles); "Show all" opens the tables, the
// written analysis and news links in place. Text is set as text, never as HTML.
import { t } from "../../i18n";
import {
  proseOf,
  type AnswerReport,
  type NewsItem,
  type ReportBlock,
} from "../../trader/answer-report";
import { h } from "../dom";
import { biSection } from "./report-bi";
import { techChart } from "./tech-chart";

/** Draws a chart block; returns its element, or null when the symbol has no market here. */
export type ChartOf = (block: Extract<ReportBlock, { type: "chart" }>) => HTMLElement | null;

function bold(text: string): (Node | string)[] {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? h("strong", {}, part) : part));
}

function prose(text: string): HTMLElement {
  const box = h("div", { class: "areport-text" });
  for (const p of proseOf(text)) {
    if (p.kind === "ul") box.append(h("ul", {}, ...p.items.map((i) => h("li", {}, ...bold(i)))));
    else box.append(h(p.kind === "h" ? "h5" : "p", {}, ...bold(p.text)));
  }
  return box;
}

const ago = (ms: number | null): string => {
  if (ms === null) return "";
  const hrs = Math.max(0, Math.round((Date.now() - ms) / 3_600_000));
  return t("assistant.report.hoursAgo", { n: String(hrs) });
};

/** "Trusted source" and "may push the price up/down" tags of a headline. */
function newsTags(i: NewsItem): HTMLElement | "" {
  const tags: HTMLElement[] = [];
  if (i.trusted) tags.push(h("em", { class: "areport-tag" }, t("assistant.report.trusted")));
  if (i.effect)
    tags.push(
      h(
        "em",
        { class: "areport-tag", "data-tone": i.effect },
        t(i.effect === "up" ? "assistant.report.mayUp" : "assistant.report.mayDown"),
      ),
    );
  return tags.length ? h("span", { class: "areport-tags" }, ...tags) : "";
}

function section(b: ReportBlock): HTMLElement | null {
  switch (b.type) {
    case "stats":
      return h(
        "div",
        { class: "areport-stats" },
        ...b.items.map((i) =>
          h(
            "div",
            { class: "areport-stat" },
            h("small", {}, i.label),
            h("strong", { "data-tone": i.tone ?? undefined }, i.value),
          ),
        ),
      );
    case "table":
      return h(
        "div",
        { class: "areport-sec" },
        h("h4", {}, b.title),
        h(
          "div",
          { class: "areport-table-wrap" },
          h(
            "table",
            { class: "areport-table" },
            h("thead", {}, h("tr", {}, ...b.columns.map((c) => h("th", { scope: "col" }, c)))),
            h("tbody", {}, ...b.rows.map((r) => h("tr", {}, ...r.map((c) => h("td", {}, c))))),
          ),
        ),
      );
    case "text":
      return h("div", { class: "areport-sec" }, b.title ? h("h4", {}, b.title) : "", prose(b.text));
    case "links":
      return h(
        "div",
        { class: "areport-sec" },
        h("h4", {}, b.title),
        ...b.items.map((i) =>
          h(
            "a",
            { class: "areport-link", href: i.url, target: "_blank", rel: "noopener noreferrer" },
            h("span", {}, i.title),
            h("small", {}, [i.source, ago(i.time)].filter(Boolean).join(" · ")),
            newsTags(i),
          ),
        ),
      );
    case "gauge":
    case "mtf":
    case "plan":
    case "scenarios":
    case "facts":
    case "tiles":
      return biSection(b);
    default:
      return null;
  }
}

/** Blocks of a playbook report that stay open beside the chart; the rest go under "Show all". */
const HERO = new Set(["gauge", "plan", "tiles"]);

export function reportCard(r: AnswerReport, chartOf: ChartOf): HTMLElement {
  const stats = r.blocks.find((b) => b.type === "stats");
  const chartBlock = r.blocks.find((b) => b.type === "chart");
  const chart =
    chartBlock?.type === "chart" ? (techChart(chartBlock) ?? chartOf(chartBlock)) : null;
  const others = r.blocks.filter((b) => b !== stats && b.type !== "chart");
  const hero = others.filter(
    (b) => HERO.has(b.type) || (r.layout === "overview" && b.type === "mtf"),
  );
  const rest = others.filter((b) => !hero.includes(b));
  const before = hero
    .filter((b) => b.type !== "plan")
    .map(section)
    .filter((x) => x !== null);
  const after = hero
    .filter((b) => b.type === "plan")
    .map(section)
    .filter((x) => x !== null);
  const more = h("div", { class: "areport-more" }, ...rest.map(section).filter((x) => x !== null));
  const card = h(
    "article",
    { class: "areport-card", "aria-label": r.title, "data-layout": r.layout || undefined },
    h(
      "header",
      { class: "areport-head" },
      h("span", { class: "areport-icon", "aria-hidden": "true" }, "▤"),
      h("div", {}, h("strong", {}, r.title), h("small", { class: "muted" }, r.subtitle)),
    ),
    stats ? (section(stats) ?? "") : "",
    ...before,
    chart ?? "",
    ...after,
    more,
  );
  if (rest.length && (stats || chart || hero.length)) {
    more.hidden = true;
    const toggle = h(
      "button",
      { type: "button", class: "btn areport-toggle", "aria-expanded": "false" },
      t("assistant.report.more"),
    );
    toggle.addEventListener("click", () => {
      more.hidden = !more.hidden;
      toggle.setAttribute("aria-expanded", String(!more.hidden));
      toggle.textContent = t(more.hidden ? "assistant.report.more" : "assistant.report.less");
    });
    card.append(toggle);
  }
  return card;
}
