// Trader settings kept in this
// browser beside the editor prefs: which notifications to show, voice, and the time zone. Pure
// reading and writing plus a change signal; the views that use a setting subscribe.

export interface TraderPrefs {
  notify: { proposals: boolean; blocked: boolean; alerts: boolean; report: boolean; news: boolean };
  voice: { draft: boolean; read: boolean };
  /** "browser" or an IANA zone name such as "Asia/Ho_Chi_Minh". */
  timeZone: string;
}

export const DEFAULT_TRADER_PREFS: TraderPrefs = {
  notify: { proposals: true, blocked: true, alerts: true, report: true, news: false },
  voice: { draft: true, read: false },
  timeZone: "browser",
};

export const TRADER_PREFS_KEY = "glot.trader.prefs.v1";

const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);

/** True when `zone` is a time zone this browser knows. */
export function validZone(zone: string): boolean {
  if (zone === "browser") return true;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Saved prefs over the defaults; unknown or malformed values fall back to the default. */
export function readTraderPrefs(text: string | null): TraderPrefs {
  let raw: Record<string, Record<string, unknown> | unknown> = {};
  try {
    raw = (JSON.parse(text ?? "{}") as typeof raw) ?? {};
  } catch {
    raw = {};
  }
  const n = (raw.notify ?? {}) as Record<string, unknown>;
  const v = (raw.voice ?? {}) as Record<string, unknown>;
  const d = DEFAULT_TRADER_PREFS;
  const zone =
    typeof raw.timeZone === "string" && validZone(raw.timeZone) ? raw.timeZone : "browser";
  return {
    notify: {
      // A2 proposals stay on while an A2 session runs; the switch cannot turn them off.
      proposals: true,
      blocked: bool(n.blocked, d.notify.blocked),
      alerts: bool(n.alerts, d.notify.alerts),
      report: bool(n.report, d.notify.report),
      news: bool(n.news, d.notify.news),
    },
    voice: { draft: bool(v.draft, d.voice.draft), read: bool(v.read, d.voice.read) },
    timeZone: zone,
  };
}

const listeners = new Set<(p: TraderPrefs) => void>();

export function loadTraderPrefs(): TraderPrefs {
  try {
    return readTraderPrefs(localStorage.getItem(TRADER_PREFS_KEY));
  } catch {
    return readTraderPrefs(null);
  }
}

export function saveTraderPrefs(p: TraderPrefs): void {
  try {
    localStorage.setItem(TRADER_PREFS_KEY, JSON.stringify(p));
  } catch {
    // storage blocked: the choice lasts for this page
  }
  for (const fn of listeners) fn(p);
}

/** Calls `fn` after every save; returns the unsubscribe function. */
export function onTraderPrefs(fn: (p: TraderPrefs) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** A few common zones for the picker, plus the browser's own. */
export function zoneChoices(browserZone: string): string[] {
  const common = [
    "UTC",
    "Asia/Ho_Chi_Minh",
    "Asia/Singapore",
    "Asia/Tokyo",
    "Europe/London",
    "Europe/Berlin",
    "America/New_York",
    "America/Chicago",
  ];
  return [...new Set([browserZone, ...common])].filter((z) => z && validZone(z));
}
