// Synthetic hourly bars for the starter project. They are made up (a seeded random walk),
// not market data, and the UI labels them "Sample data" (brand rule 8).

export const SAMPLE_BARS_PATH = "data/sample-bars.csv";
export const SAMPLE_SYMBOL = "TG:SAMPLE:DEMO";
const START = Date.UTC(2024, 0, 1); // 2024-01-01 00:00 UTC
const HOUR = 3_600_000;

export function isSampleData(path: string): boolean {
  return path === SAMPLE_BARS_PATH;
}

/** Deterministic: the same call always returns the same CSV. */
export function sampleBarsCsv(count = 2000, seed = 7): string {
  let s = seed >>> 0;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
  const rows = ["time,open,high,low,close,volume"];
  let price = 100;
  let drift = 0;
  for (let i = 0; i < count; i++) {
    if (i % 200 === 0) drift = (rand() - 0.5) * 0.08;
    const open = price;
    const close = Math.max(1, open + drift + (rand() - 0.5) * 1.2);
    const high = Math.max(open, close) + rand() * 0.4;
    const low = Math.min(open, close) - rand() * 0.4;
    const volume = Math.round(500 + rand() * 1500);
    rows.push(
      [START + i * HOUR, open, high, low, close]
        .map((v, k) => (k === 0 ? v : v.toFixed(2)))
        .join(",") + `,${volume}`,
    );
    price = close;
  }
  return rows.join("\n") + "\n";
}
