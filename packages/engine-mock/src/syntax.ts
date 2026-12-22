// A tiny stand-in for glot-syntax: enough rules to make diagnostics appear in tests.
// It is not the Glot grammar; the real engine is the source of truth.

export interface MockSyntaxError {
  line: number; // 1-based
  col: number; // 1-based
  message: string;
}

export function mockParse(text: string): MockSyntaxError | null {
  const lines = text.split("\n");
  if (!/^glot \d+\.\d+\s*$/.test(lines[0] ?? "")) {
    return { line: 1, col: 1, message: "expected `glot <version>` on the first line" };
  }
  for (let i = 0; i < lines.length; i++) {
    const row = lines[i] ?? "";
    const m = /^(\s*)let\s*=/.exec(row);
    if (m) return { line: i + 1, col: (m[1]?.length ?? 0) + 5, message: "expected a name" };
    const opens = (row.match(/\(/g) ?? []).length;
    const closes = (row.match(/\)/g) ?? []).length;
    if (opens !== closes) return { line: i + 1, col: row.length + 1, message: "expected `)`" };
  }
  return null;
}

export const KEYWORDS = [
  "glot",
  "indicator",
  "strategy",
  "input",
  "let",
  "var",
  "if",
  "else",
  "for",
  "fn",
  "return",
  "and",
  "or",
  "not",
  "true",
  "false",
  "na",
  "crosses_over",
  "crosses_under",
];

export const BUILTINS: [string, string, string][] = [
  ["close", "close: series<price>", "Close price of the current bar."],
  ["open", "open: series<price>", "Open price of the current bar."],
  [
    "ta.sma",
    "fn ta.sma(source: series<float>, length: int) -> series<float>",
    "Simple moving average.",
  ],
  [
    "ta.ema",
    "fn ta.ema(source: series<float>, length: int) -> series<float>",
    "Exponential moving average.",
  ],
  ["plot", "fn plot(value: series<float>, title: string)", "Plot a series on the chart."],
];
