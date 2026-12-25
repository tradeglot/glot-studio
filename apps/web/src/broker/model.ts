// State of the Broker workspace demo: what the person changes stays in memory and is gone on
// reload. Nothing here sends a message, reads an account or reaches a server.
import { CLIENTS, EXPOSURE, PRODUCTS, type Client, type Exposure } from "./data";

/** At or under this margin level an account needs a person today. */
export const MARGIN_URGENT = 130;
/** At or under this level it is worth watching. */
export const MARGIN_WATCH = 150;

export type MarginState = "none" | "ok" | "watch" | "urgent";
export type ClientFilter = "all" | "margin" | "verify" | "demo";

export function marginState(margin: number | null): MarginState {
  if (margin === null) return "none";
  if (margin <= MARGIN_URGENT) return "urgent";
  return margin <= MARGIN_WATCH ? "watch" : "ok";
}

/** Net client lots: above zero clients are net long. Rounded to 0.1 lot. */
export const net = (e: Pick<Exposure, "buy" | "sell">): number =>
  Math.round((e.buy - e.sell) * 10) / 10;

/** Accounts for the Clients table, lowest margin level first. */
export function filterClients(
  query: string,
  filter: ClientFilter,
  all: readonly Client[] = CLIENTS,
): Client[] {
  const q = query.trim().toLowerCase().replace(/^#/, "");
  return all
    .filter((c) => !q || c.account.includes(q) || c.country.toLowerCase() === q)
    .filter((c) => {
      if (filter === "margin") return ["watch", "urgent"].includes(marginState(c.margin));
      if (filter === "verify") return c.verified === "pending";
      return filter === "all" || c.kind === "demo";
    })
    .sort((a, b) => (a.margin ?? 1e9) - (b.margin ?? 1e9));
}

export type AuditKind =
  "threshold" | "product.show" | "product.hide" | "notice" | "report" | "profile" | "backup";

export interface AuditEntry {
  time: string;
  /** "you" for what the person did in this demo, else the sample actor. */
  who: "you" | "system" | "risk" | "support";
  kind: AuditKind;
  detail: string;
}

export interface Profile {
  name: string;
  domain: string;
  color: string;
}

const SAMPLE_AUDIT: readonly AuditEntry[] = [
  { time: "09:41", who: "support", kind: "notice", detail: "#20702" },
  { time: "08:55", who: "risk", kind: "threshold", detail: "XAUUSD: 100.0" },
  { time: "03:00", who: "system", kind: "backup", detail: "" },
];

const clock = (d: Date): string =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

export class BrokerDemo {
  readonly thresholds = new Map(EXPOSURE.map((e) => [e.symbol, e.alertAt]));
  readonly hidden = new Set<string>(["XAGUSD"]);
  readonly noticed = new Set<string>();
  readonly audit: AuditEntry[] = [...SAMPLE_AUDIT];
  /** What the Clients section shows, kept while other sections are open. */
  readonly list: { query: string; filter: ClientFilter; account: string | null } = {
    query: "",
    filter: "all",
    account: null,
  };
  profile: Profile = { name: "Broker A", domain: "trade.broker-a.example", color: "#2266de" };
  private readonly subs: (() => void)[] = [];

  constructor(private readonly now: () => Date = () => new Date()) {}

  onChange(fn: () => void): void {
    this.subs.push(fn);
  }

  /** Symbols whose net position reached the alert level. */
  breaches(): Exposure[] {
    return EXPOSURE.filter((e) => Math.abs(net(e)) >= this.thresholds.get(e.symbol)!);
  }

  /** Accounts at an urgent margin level that got no notice yet. */
  marginCalls(): Client[] {
    return filterClients("", "margin").filter(
      (c) => marginState(c.margin) === "urgent" && !this.noticed.has(c.account),
    );
  }

  /** False when the value is not a usable number of lots; the old level then stays. */
  setThreshold(symbol: string, lots: number): boolean {
    if (!this.thresholds.has(symbol) || !Number.isFinite(lots) || lots <= 0) return false;
    if (lots === this.thresholds.get(symbol)) return true;
    this.thresholds.set(symbol, lots);
    this.log("threshold", `${symbol}: ${lots.toFixed(1)}`);
    return true;
  }

  setShown(symbol: string, shown: boolean): void {
    if (!PRODUCTS.some((p) => p.symbol === symbol) || shown !== this.hidden.has(symbol)) return;
    if (shown) this.hidden.delete(symbol);
    else this.hidden.add(symbol);
    this.log(shown ? "product.show" : "product.hide", symbol);
  }

  notice(account: string): void {
    this.noticed.add(account);
    this.log("notice", `#${account}`);
  }

  saveProfile(next: Profile): void {
    this.profile = { ...next };
    this.log("profile", next.name);
  }

  log(kind: AuditKind, detail: string): void {
    this.audit.unshift({ time: clock(this.now()), who: "you", kind, detail });
    for (const fn of this.subs) fn();
  }
}

const cell = (v: string | number): string => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

/** The exposure report as CSV; the first line says the figures are samples. */
export function exposureCsv(demo: BrokerDemo): string {
  const rows: (string | number)[][] = [
    ["SAMPLE DATA, NOT A REAL BROKER"],
    ["symbol", "client_buy_lots", "client_sell_lots", "net_lots", "alert_at_lots"],
    ...EXPOSURE.map((e) => [
      e.symbol,
      e.buy.toFixed(1),
      e.sell.toFixed(1),
      net(e).toFixed(1),
      demo.thresholds.get(e.symbol)!.toFixed(1),
    ]),
  ];
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}

/** Accounts at or under the watch level as CSV. */
export function marginCsv(): string {
  const rows: (string | number)[][] = [
    ["SAMPLE DATA, NOT A REAL BROKER"],
    ["account", "country", "equity_usd", "open_pl_usd", "margin_level_pct"],
    ...filterClients("", "margin").map((c) => [
      c.account,
      c.country,
      c.equity.toFixed(2),
      c.openPl.toFixed(2),
      c.margin ?? "",
    ]),
  ];
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}
