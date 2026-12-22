// BI blocks of an analysis report, as the hub builds them for its analysis playbooks
// (the hub's report): bias gauge, timeframe table, the
// rule-based trade plan, scenarios, pair facts and market overview tiles, plus the drawings the
// technical chart gains (trend channel, entry zone with stop and targets, projected path).
// Parsed and bounded here; drawn by `ui/assistant/report-bi.ts` and `ui/assistant/tech-chart.ts`.
// A plan is a described idea, not an order: nothing here drafts or sends one.

export type Tone = "up" | "down" | null;

export type BiBlock =
  | {
      type: "gauge";
      title: string;
      score: number;
      verdict: string;
      tone: Tone;
      note: string;
      timeframe: string;
      parts: { label: string; score: number }[];
    }
  | {
      type: "mtf";
      title: string;
      columns: string[];
      rows: {
        tf: string;
        trend: string;
        tone: Tone;
        score: number;
        rsi: string;
        structure: string;
      }[];
    }
  | {
      type: "plan";
      title: string;
      side: "BUY" | "SELL" | "WAIT";
      sideLabel: string;
      tone: Tone;
      rr: string;
      reason: string;
      note: string;
      rows: { label: string; value: string; tone: Tone }[];
    }
  | {
      type: "scenarios";
      title: string;
      items: { title: string; tone: Tone; when: string; target: string }[];
    }
  | { type: "facts"; title: string; items: { label: string; value: string }[] }
  | {
      type: "tiles";
      title: string;
      items: {
        symbol: string;
        price: string;
        change: string;
        tone: Tone;
        verdict: string;
        score: number | null;
        spark: number[];
      }[];
    };

/** Drawings a chart block may carry. */
export interface ChartExtras {
  channel: { bars: number; mid: [number, number]; width: number } | null;
  plan: { side: "BUY" | "SELL"; zone: [number, number]; sl: number; tp: number[] } | null;
  ahead: number;
  path: [number, number][];
}

const s = (v: unknown, n = 200): string =>
  typeof v === "string" || typeof v === "number" ? String(v).slice(0, n) : "";
const list = (v: unknown, n: number): unknown[] => (Array.isArray(v) ? v.slice(0, n) : []);
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const tone = (v: unknown): Tone => (v === "up" || v === "down" ? v : null);
const score = (v: unknown): number =>
  finite(v) ? Math.max(-100, Math.min(100, Math.round(v))) : 0;

/** A BI block, or null when the type is not one of them or it is empty. */
export function biBlock(raw: unknown): BiBlock | null {
  const b = rec(raw);
  switch (b.type) {
    case "gauge":
      return {
        type: "gauge",
        title: s(b.title, 80),
        score: score(b.score),
        verdict: s(b.verdict, 40),
        tone: tone(b.tone),
        note: s(b.note, 80),
        timeframe: s(b.timeframe, 4),
        parts: list(b.parts, 6).map((x) => ({
          label: s(rec(x).label, 30),
          score: score(rec(x).score),
        })),
      };
    case "mtf":
      return {
        type: "mtf",
        title: s(b.title, 80),
        columns: list(b.columns, 5).map((c) => s(c, 20)),
        rows: list(b.rows, 8).map((x) => {
          const r = rec(x);
          return {
            tf: s(r.tf, 12),
            trend: s(r.trend, 20),
            tone: tone(r.tone),
            score: score(r.score),
            rsi: r.rsi === null || r.rsi === undefined ? "—" : s(r.rsi, 8),
            structure: s(r.structure, 20),
          };
        }),
      };
    case "plan": {
      const side = b.side === "BUY" || b.side === "SELL" ? b.side : "WAIT";
      return {
        type: "plan",
        title: s(b.title, 80),
        side,
        sideLabel: s(b.side_label, 40) || side,
        tone: tone(b.tone),
        rr: s(b.rr, 20),
        reason: s(b.reason, 200),
        note: s(b.note, 300),
        rows: list(b.rows, 6).map((x) => ({
          label: s(rec(x).label, 40),
          value: s(rec(x).value, 60),
          tone: tone(rec(x).tone),
        })),
      };
    }
    case "scenarios":
      return {
        type: "scenarios",
        title: s(b.title, 80),
        items: list(b.items, 4).map((x) => {
          const i = rec(x);
          return {
            title: s(i.title, 60),
            tone: tone(i.tone),
            when: s(i.when, 80),
            target: s(i.target, 60),
          };
        }),
      };
    case "facts":
      return {
        type: "facts",
        title: s(b.title, 80),
        items: list(b.items, 6).map((x) => ({
          label: s(rec(x).label, 40),
          value: s(rec(x).value, 200),
        })),
      };
    case "tiles":
      return {
        type: "tiles",
        title: s(b.title, 80),
        items: list(b.items, 8).map((x) => {
          const i = rec(x);
          return {
            symbol: s(i.symbol, 20),
            price: s(i.price, 30),
            change: s(i.change, 20),
            tone: tone(i.tone),
            verdict: s(i.verdict, 30),
            score: finite(i.score) ? score(i.score) : null,
            spark: list(i.spark, 60).filter(finite),
          };
        }),
      };
    default:
      return null;
  }
}

/** The drawings of a chart block; missing or bad parts are left out. */
export function chartExtras(b: Record<string, unknown>): ChartExtras {
  const ch = rec(b.channel);
  const mid = list(ch.mid, 2);
  const channel =
    finite(ch.bars) && ch.bars > 1 && mid.length === 2 && mid.every(finite) && finite(ch.width)
      ? {
          bars: Math.min(200, Math.round(ch.bars)),
          mid: mid as [number, number],
          width: Math.abs(ch.width),
        }
      : null;
  const p = rec(b.plan);
  const zone = list(p.entry_zone, 2);
  const plan =
    (p.side === "BUY" || p.side === "SELL") &&
    zone.length === 2 &&
    zone.every(finite) &&
    finite(p.sl)
      ? {
          side: p.side as "BUY" | "SELL",
          zone: zone as [number, number],
          sl: p.sl,
          tp: list(p.tp, 3).filter(finite),
        }
      : null;
  const ahead = finite(b.ahead) ? Math.max(0, Math.min(40, Math.round(b.ahead))) : 0;
  const path = list(b.path, 6)
    .filter((x): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every(finite))
    .map(([k, v]) => [Math.max(0, Math.min(ahead, k)), v] as [number, number]);
  return { channel, plan, ahead, path };
}
