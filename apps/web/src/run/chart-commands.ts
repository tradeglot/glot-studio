// What a line typed in the chart's "/" box means. Pure: the box (`ui/chart-command-box.ts`)
// shows these commands and `ui/chart-tools.ts` runs them. Words work in English and Vietnamese,
// with or without accents. No command here places, changes or cancels an order.
import type { DrawingKind } from "@glot-studio/chart";
import type { Timeframe } from "@glot-studio/data-feed";
import { filterSymbols, normalize, type SymbolEntry } from "../ui/symbol-list";

export type SideTab = "objects" | "data";
/** Charts shown at once, each on its own timeframe. */
export type GridCount = 1 | 2 | 4;

export type ChartCommand =
  | { id: "timeframe"; tf: Timeframe }
  | { id: "symbol"; entry: SymbolEntry }
  | { id: "addStudy" | "removeStudy" | "toggleStudy"; path: string; title: string }
  | { id: "tool"; kind: DrawingKind }
  | { id: "level"; price: number }
  | { id: "goto"; time: number }
  | { id: "side"; tab: SideTab }
  | { id: "grid"; count: GridCount }
  | { id: "hideDrawings" | "showDrawings" | "alert" }
  | { id: "ask"; text: string };

export interface CommandContext {
  symbols: readonly SymbolEntry[];
  /** Timeframes apply to live markets only; a data file keeps its own. */
  live: boolean;
  /** Indicator files of the project, and whether each is on the chart. */
  studies: readonly { path: string; title: string; shown: boolean }[];
  drawings: number;
}

const TF_WORDS: Record<Timeframe, string[]> = {
  M1: ["m1", "1m"],
  M5: ["m5", "5m"],
  M15: ["m15", "15m"],
  M30: ["m30", "30m"],
  H1: ["h1", "1h"],
  H4: ["h4", "4h"],
  D1: ["d1", "1d"],
};

/** Commands found by name, in the order the empty box lists them. */
const NAMED: { command: ChartCommand; words: string[] }[] = [
  { command: { id: "side", tab: "objects" }, words: ["objects", "list", "đối tượng"] },
  { command: { id: "side", tab: "data" }, words: ["data", "candles", "số liệu", "bảng", "nến"] },
  { command: { id: "grid", count: 1 }, words: ["1 chart", "one chart", "1 biểu đồ"] },
  { command: { id: "grid", count: 2 }, words: ["2 charts", "grid", "2 biểu đồ", "lưới"] },
  { command: { id: "grid", count: 4 }, words: ["4 charts", "grid", "4 biểu đồ", "lưới"] },
  { command: { id: "tool", kind: "hline" }, words: ["hline", "horizontal line", "đường ngang"] },
  { command: { id: "tool", kind: "trend" }, words: ["trend line", "line", "xu hướng"] },
  { command: { id: "tool", kind: "rect" }, words: ["rectangle", "box", "hình chữ nhật"] },
  { command: { id: "tool", kind: "measure" }, words: ["measure", "ruler", "đo"] },
  { command: { id: "hideDrawings" }, words: ["hide drawings", "ẩn hình vẽ"] },
  { command: { id: "showDrawings" }, words: ["show drawings", "hiện hình vẽ"] },
  { command: { id: "alert" }, words: ["alert", "cảnh báo"] },
];

const LEVEL = /^(?:hline|line|level|duongngang|ngang|gia)$/;
const GOTO = /^(?:go|goto|date|den|toi|ngay|denngay)$/;
const REMOVE = /^(?:remove|delete|xoa|bo)$/;
const TOGGLE = /^(?:hide|show|an|hien)$/;
const TIMEFRAME = /^(?:tf|timeframe|khung)$/;

/** "4,116.40" (international format) to 4116.4; anything else is not a price. */
export function parsePrice(text: string): number | null {
  if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(text)) return null;
  const n = Number(text.replace(/,/g, ""));
  return n > 0 ? n : null;
}

/** "2026-12-01" or "2026-12-01 14:30" in UTC, the time zone of the chart's axis. */
export function parseTime(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(text.trim());
  if (!m) return null;
  const [y, mo, d, hh, mm] = m.slice(1).map((v) => Number(v ?? 0)) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const at = new Date(Date.UTC(y, mo - 1, d, hh, mm));
  const same = at.getUTCMonth() === mo - 1 && at.getUTCDate() === d && hh < 24 && mm < 60;
  return same ? at.getTime() : null;
}

/** The typed words start the command's words, in order ("trend l" finds "trend line"). */
function named(words: string[], query: string): boolean {
  const q = normalize(query);
  // One letter is the start of a symbol far more often than of a command.
  return q.length > 1 && words.some((w) => normalize(w).startsWith(q));
}

function studyCommands(first: string, rest: string, ctx: CommandContext): ChartCommand[] {
  const id = REMOVE.test(first) ? "removeStudy" : TOGGLE.test(first) ? "toggleStudy" : null;
  const add = /^(?:add|them)$/.test(first);
  const q = normalize(id || add ? rest : `${first}${rest}`);
  if (!q && !id && !add) return [];
  return ctx.studies
    .filter((s) => (id ? s.shown : !s.shown))
    .filter((s) => normalize(s.title).includes(q) || normalize(s.path).includes(q))
    .slice(0, 5)
    .map((s) => ({ id: id ?? "addStudy", path: s.path, title: s.title }));
}

/** The commands a query can mean, the likeliest first. */
export function readCommands(raw: string, ctx: CommandContext): ChartCommand[] {
  const query = raw.replace(/^\s*\//, "").trim();
  const usable = NAMED.filter(
    ({ command: c }) => (c.id !== "hideDrawings" && c.id !== "showDrawings") || ctx.drawings > 0,
  );
  if (!query) return usable.map((n) => n.command);
  const ask: ChartCommand = { id: "ask", text: query.replace(/^(?:\?|ask\s|hỏi\s)\s*/i, "") };
  if (/^(?:\?|ask\s|hỏi\s)/i.test(query)) return ask.text ? [ask] : [];

  const [head = "", ...tail] = query.split(/\s+/);
  const first = normalize(head);
  const rest = tail.join(" ");
  const out: ChartCommand[] = [];

  // "line 4,116.40", "đường ngang 90" or a bare price; the same for a date.
  const [, word = "", number = ""] = /^(\D*?)\s*(\d.*)$/.exec(query) ?? [];
  const lead = normalize(word);
  const price = !lead || LEVEL.test(lead) ? parsePrice(number) : null;
  if (price !== null) out.push({ id: "level", price });
  const time = !lead || GOTO.test(lead) ? parseTime(number) : null;
  if (time !== null) out.push({ id: "goto", time });
  if (ctx.live) {
    const typed = normalize(TIMEFRAME.test(first) ? rest : query);
    for (const [tf, words] of Object.entries(TF_WORDS))
      if (words.includes(typed)) out.push({ id: "timeframe", tf: tf as Timeframe });
  }
  out.push(...usable.filter((n) => named(n.words, query)).map((n) => n.command));
  out.push(...studyCommands(first, rest, ctx));
  for (const entry of filterSymbols(ctx.symbols, query, 5)) out.push({ id: "symbol", entry });
  return [...out, ask];
}
