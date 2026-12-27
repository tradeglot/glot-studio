// A report card of a chat answer (like Claude's artifacts), as the hub builds it from the tool
// results of a turn (the hub's report): key numbers, a technical
// chart (the candles the analysis read, SMA lines, support and resistance), tables, the written
// analysis and news links tagged "trusted source" and with their likely effect. Parsed and bounded here;
// the view is `ui/assistant/report-card.ts`.
import type { Timeframe } from "@glot-studio/data-feed";
import type { Code } from "../library/saved";
import { biBlock, chartExtras, type BiBlock, type ChartExtras } from "./answer-report-bi";

export type ReportBlock =
  | { type: "stats"; items: { label: string; value: string; tone: "up" | "down" | null }[] }
  | {
      type: "chart";
      symbol: string;
      tf: Timeframe;
      levels: { price: number; label: string; kind: "support" | "resistance" | "other" }[];
      /** The candles the analysis read, `[timeMs, open, high, low, close]`, oldest first. */
      candles: [number, number, number, number, number][];
      lines: { name: string; values: (number | null)[] }[];
      /** Drawings of an analysis playbook: channel, plan zone and lines, projected path. */
      extras: ChartExtras;
    }
  | { type: "table"; title: string; columns: string[]; rows: string[][] }
  | { type: "text"; title: string; text: string }
  | {
      type: "links";
      title: string;
      items: NewsItem[];
    }
  | BiBlock;

export interface NewsItem {
  title: string;
  url: string;
  source: string;
  time: number | null;
  /** From one of the hub's trusted sources for this kind of symbol. */
  trusted: boolean;
  /** Usual first reaction of the symbol to what the headline says, from the hub's drivers. */
  effect: "up" | "down" | null;
}

export type ChartBlock = Extract<ReportBlock, { type: "chart" }>;

export interface AnswerReport {
  /** The hub's playbook ("pair", "trend", "plan", "levels", "overview"), or "" for a plain report. */
  layout: string;
  title: string;
  subtitle: string;
  blocks: ReportBlock[];
  /** A program the assistant wrote; `ok`: the hub checked that it compiles and runs. */
  code?: Code & { ok: boolean };
}

const TFS = new Set(["M1", "M5", "M15", "M30", "H1", "H4", "D1"]);
const s = (v: unknown, n = 200): string =>
  typeof v === "string" || typeof v === "number" ? String(v).slice(0, n) : "";
const list = (v: unknown, n: number): unknown[] => (Array.isArray(v) ? v.slice(0, n) : []);
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const MAX_BARS = 200;

/**
 * The newest MAX_BARS candles and their lines, kept index-aligned: a bad candle drops its line
 * values too, and lines are cut to the candles.
 */
function chartSeries(b: Record<string, unknown>): Pick<ChartBlock, "candles" | "lines"> {
  const raw = Array.isArray(b.candles) ? b.candles.slice(-MAX_BARS) : [];
  const offset = (Array.isArray(b.candles) ? b.candles.length : 0) - raw.length;
  const keep: number[] = [];
  const candles: ChartBlock["candles"] = [];
  raw.forEach((r, i) => {
    if (Array.isArray(r) && r.length === 5 && r.every(finite)) {
      keep.push(i + offset);
      candles.push(r as ChartBlock["candles"][number]);
    }
  });
  const lines = list(b.lines, 2).map((x) => {
    const l = rec(x);
    const values = Array.isArray(l.values) ? l.values : [];
    return { name: s(l.name, 20), values: keep.map((i) => (finite(values[i]) ? values[i] : null)) };
  });
  return { candles, lines };
}

function effectOf(v: unknown): "up" | "down" | null {
  const first = rec(list(v, 1)[0]);
  return first.effect === "up" || first.effect === "down" ? first.effect : null;
}

function block(raw: unknown): ReportBlock | null {
  const b = rec(raw);
  switch (b.type) {
    case "stats":
      return {
        type: "stats",
        items: list(b.items, 8).map((x) => {
          const i = rec(x);
          return {
            label: s(i.label, 40),
            value: s(i.value, 40),
            tone: i.tone === "up" || i.tone === "down" ? i.tone : null,
          };
        }),
      };
    case "chart": {
      const symbol = s(b.symbol, 40).toUpperCase();
      if (!symbol) return null;
      const tf = (TFS.has(String(b.timeframe)) ? b.timeframe : "H1") as Timeframe;
      const levels = list(b.levels, 8)
        .map((x) => rec(x))
        .filter((l) => typeof l.price === "number" && Number.isFinite(l.price))
        .map((l) => ({
          price: l.price as number,
          label: s(l.label, 40),
          kind: (l.kind === "support" || l.kind === "resistance" ? l.kind : "other") as
            "support" | "resistance" | "other",
        }));
      return { type: "chart", symbol, tf, levels, ...chartSeries(b), extras: chartExtras(b) };
    }
    case "table":
      return {
        type: "table",
        title: s(b.title),
        columns: list(b.columns, 8).map((c) => s(c, 40)),
        rows: list(b.rows, 20).map((r) => list(r, 8).map((c) => s(c, 80))),
      };
    case "text":
      return { type: "text", title: s(b.title), text: s(b.text, 4000) };
    case "links":
      return {
        type: "links",
        title: s(b.title),
        items: list(b.items, 8)
          .map((x) => rec(x))
          .filter((i) => typeof i.url === "string" && /^https:\/\//.test(i.url))
          .map((i) => ({
            title: s(i.title),
            url: s(i.url, 500),
            source: s(i.source, 60),
            time: typeof i.time === "number" ? i.time : null,
            trusted: i.trusted === true,
            effect: effectOf(i.impact),
          })),
      };
    default:
      return biBlock(b);
  }
}

const LAYOUTS = new Set(["pair", "trend", "plan", "levels", "overview"]);

/** Longest program a card carries: a longer one is not cut, it would not compile. */
const MAX_CODE = 20_000;

/** The program of a card, with a safe file name; null without one. */
function codeOf(raw: unknown): AnswerReport["code"] | null {
  const c = rec(raw);
  if (typeof c.source !== "string" || !c.source.trim() || c.source.length > MAX_CODE) return null;
  const name = /^[\w-]{1,60}\.glot$/.test(String(c.name)) ? String(c.name) : "strategy.glot";
  return { name, source: c.source, ok: c.ok === true };
}

/** The report of a `{ kind: "report" }` card, or null. */
export function reportOf(raw: unknown): AnswerReport | null {
  const r = rec(raw);
  if (r.kind !== "report") return null;
  const title = { title: s(r.title), subtitle: s(r.subtitle, 300) };
  // The text and link blocks of a program are for apps that cannot draw `code`.
  const code = codeOf(r.code);
  if (code) return { layout: "", ...title, blocks: [], code };
  const blocks = list(r.blocks, 12)
    .map(block)
    .filter((b): b is ReportBlock => b !== null);
  if (!blocks.length) return null;
  const layout = LAYOUTS.has(String(r.layout)) ? String(r.layout) : "";
  return { layout, ...title, blocks };
}

export type Prose =
  { kind: "h"; text: string } | { kind: "p"; text: string } | { kind: "ul"; items: string[] };

/** Plain text read as headings ("#"), "-" bullet lists and paragraphs. */
export function proseOf(text: string): Prose[] {
  const out: Prose[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const bullet = /^[-*•] (.+)$/.exec(line);
    const last = out.at(-1);
    if (bullet) {
      if (last?.kind === "ul") last.items.push(bullet[1]!);
      else out.push({ kind: "ul", items: [bullet[1]!] });
      continue;
    }
    const head = /^#{1,4} (.+)$/.exec(line);
    out.push(head ? { kind: "h", text: head[1]! } : { kind: "p", text: line });
  }
  return out;
}
