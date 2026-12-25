// Made-up numbers for the Broker workspace demo. No real broker, client or price is behind them.

export interface Exposure {
  symbol: string;
  /** Lots clients hold on each side. */
  buy: number;
  sell: number;
  /** Move over the last hour, percent. */
  move: number;
  /** Net lots, either side, from which the desk wants an alert. */
  alertAt: number;
}

export type Check = "done" | "pending";

export interface Client {
  account: string;
  country: string;
  kind: "live" | "demo";
  equity: number;
  openPl: number;
  /** Margin level in percent; null with nothing open. */
  margin: number | null;
  verified: Check;
}

export interface Product {
  symbol: string;
  group: "metals" | "fx" | "crypto" | "index";
  /** Typical spread in points, as the broker's own server quotes it. */
  spread: number;
  hours: string;
  serverName: string;
}

export const EXPOSURE: readonly Exposure[] = [
  { symbol: "XAUUSD", buy: 412.6, sell: 298.1, move: 0.42, alertAt: 100 },
  { symbol: "EURUSD", buy: 188.0, sell: 201.4, move: 0.08, alertAt: 80 },
  { symbol: "BTCUSD", buy: 22.3, sell: 9.7, move: 1.2, alertAt: 20 },
  { symbol: "US500", buy: 64.0, sell: 70.2, move: 0.22, alertAt: 40 },
];

const client = (
  account: string,
  country: string,
  kind: Client["kind"],
  equity: number,
  openPl: number,
  margin: number | null,
  verified: Check = "done",
): Client => ({ account, country, kind, equity, openPl, margin, verified });

export const CLIENTS: readonly Client[] = [
  client("20418", "SG", "live", 8420.5, -1260.4, 112),
  client("20977", "MY", "live", 3110.0, -402.15, 128),
  client("20388", "TH", "live", 15210.0, 842.15, 312),
  client("20301", "SG", "live", 3980.2, 126.8, 540),
  client("20655", "ID", "live", 1204.0, 0, null, "pending"),
  client("20702", "MY", "live", 27640.75, -318.6, 148),
  client("20819", "TH", "live", 640.0, 0, null, "pending"),
  client("20120", "SG", "live", 52100.0, 2214.3, 890),
  client("20564", "ID", "live", 7055.4, -96.2, 265),
  client("50120", "SG", "demo", 10000.0, 215.6, 780),
  client("50055", "TH", "demo", 50000.0, -430.9, 905),
  client("50311", "MY", "demo", 10000.0, 0, null),
];

export const PRODUCTS: readonly Product[] = [
  { symbol: "XAUUSD", group: "metals", spread: 18, hours: "01:00–24:00", serverName: "XAUUSD.m" },
  { symbol: "XAGUSD", group: "metals", spread: 25, hours: "01:00–24:00", serverName: "XAGUSD.m" },
  { symbol: "EURUSD", group: "fx", spread: 9, hours: "00:00–24:00", serverName: "EURUSD.m" },
  { symbol: "GBPUSD", group: "fx", spread: 12, hours: "00:00–24:00", serverName: "GBPUSD.m" },
  { symbol: "USDJPY", group: "fx", spread: 10, hours: "00:00–24:00", serverName: "USDJPY.m" },
  { symbol: "BTCUSD", group: "crypto", spread: 1450, hours: "00:00–24:00", serverName: "BTCUSD" },
  { symbol: "US500", group: "index", spread: 45, hours: "01:00–24:00", serverName: "SPX500" },
];

/** Whole-server figures the sample tables are a cut of. */
export const TOTALS = { activeToday: 1284, activeChange: 6.2, marginUsed: 38.4, marginAlert: 60 };

export const COUNTRIES: readonly string[] = ["SG", "MY", "TH", "ID"];
