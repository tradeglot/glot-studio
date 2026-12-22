// Saving the paper account in browser storage (or anything with getItem and setItem).

import type { Closed, EquityDay, JournalEntry, Pending, Position, Rules } from "./types";
import { DEFAULT_RULES, START_BALANCE } from "./types";

export const STORE_KEY = "glot.paper.v1";
export const OLD_KEY = "glot.paper.old";
export const STATE_VERSION = 1;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Start of the current trading day: its key (a date) and the equity then. */
export interface DayMark {
  key: string;
  startEquity: number;
}

export interface PaperState {
  version: 1;
  balance: number;
  positions: Position[];
  pending: Pending[];
  history: Closed[];
  journal: JournalEntry[];
  rules: Rules;
  /** Next order id. */
  seq: number;
  day: DayMark | null;
  /** Highest equity seen (drawdown rule); absent in states saved before it existed. */
  peak?: number;
  /** Equity at the first quote of each day (Portfolio curve); absent in older states. */
  days?: EquityDay[];
}

export function freshState(rules: Rules = DEFAULT_RULES): PaperState {
  return {
    version: STATE_VERSION,
    balance: START_BALANCE,
    positions: [],
    pending: [],
    history: [],
    journal: [],
    rules: { ...rules },
    seq: 1,
    day: null,
  };
}

function looksValid(x: unknown): x is PaperState {
  if (typeof x !== "object" || x === null) return false;
  const s = x as Record<string, unknown>;
  return (
    s.version === STATE_VERSION &&
    typeof s.balance === "number" &&
    Array.isArray(s.positions) &&
    Array.isArray(s.pending) &&
    Array.isArray(s.history) &&
    Array.isArray(s.journal) &&
    typeof s.rules === "object" &&
    s.rules !== null &&
    typeof s.seq === "number"
  );
}

/**
 * Read the saved account. Nothing saved: a fresh account. A blob of another version or one that
 * does not parse: a fresh account, and the old blob is kept under `glot.paper.old`.
 */
export function loadAccount(storage: StorageLike): PaperState {
  const raw = storage.getItem(STORE_KEY);
  if (raw === null) return freshState();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  if (looksValid(parsed)) {
    return { ...parsed, rules: { ...DEFAULT_RULES, ...parsed.rules }, day: parsed.day ?? null };
  }
  storage.setItem(OLD_KEY, raw);
  return freshState();
}

export function saveAccount(storage: StorageLike, state: PaperState): void {
  storage.setItem(STORE_KEY, JSON.stringify(state));
}
