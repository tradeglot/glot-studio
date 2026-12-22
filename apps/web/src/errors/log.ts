// Error log: every problem the Studio meets in one list (conversion report items, compile
// errors, chart run errors, failed backtests), kept in this browser. Entries close by themselves
// when the cause goes away: the compiler stops reporting it, the next run or backtest of that file
// succeeds, or the converted line it points at was rewritten.

export type ErrorSource = "convert" | "compile" | "run" | "backtest";

export interface ErrorEntry {
  id: string;
  /** Epoch milliseconds of the last time it was seen. */
  at: number;
  source: ErrorSource;
  severity: "error" | "warning";
  code?: string;
  message: string;
  path?: string;
  line?: number;
  col?: number;
  /** The Glot line a conversion item points at; the entry closes when that line is gone. */
  snippet?: string;
  /** Source language of a conversion entry, and the source line it came from. */
  language?: "pine" | "mql5" | "mql4";
  sourceLine?: string;
  status: "open" | "fixed";
}

const KEY = "glot-studio.error-log";
const MAX = 200;

function keyOf(e: Omit<ErrorEntry, "id" | "at" | "status">): string {
  return [e.source, e.path ?? "", e.code ?? "", e.message, e.snippet ?? ""].join("\u0001");
}

export class ErrorLog {
  private entries: ErrorEntry[] = [];
  private listeners: (() => void)[] = [];
  private seq = 0;

  constructor(private readonly storage: Storage | null = safeStorage()) {
    try {
      const saved = JSON.parse(this.storage?.getItem(KEY) ?? "[]") as ErrorEntry[];
      if (Array.isArray(saved)) this.entries = saved.slice(0, MAX);
    } catch {
      this.entries = [];
    }
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  list(): readonly ErrorEntry[] {
    return this.entries;
  }

  openCount(): number {
    return this.entries.filter((e) => e.status === "open").length;
  }

  /** Adds or refreshes an entry (same source, file, code, message and snippet). */
  add(e: Omit<ErrorEntry, "id" | "at" | "status">, now = Date.now()): ErrorEntry {
    const k = keyOf(e);
    const found = this.entries.find((x) => keyOf(x) === k);
    if (found) {
      Object.assign(found, e, { at: now, status: "open" });
      this.entries = [found, ...this.entries.filter((x) => x !== found)];
    } else {
      const entry: ErrorEntry = {
        ...e,
        id: `${now.toString(36)}-${this.seq++}`,
        at: now,
        status: "open",
      };
      this.entries = [entry, ...this.entries].slice(0, MAX);
    }
    this.changed();
    return this.entries[0]!;
  }

  /** Marks open entries matching `pick` as fixed; returns how many changed. */
  resolve(pick: (e: ErrorEntry) => boolean): number {
    let n = 0;
    for (const e of this.entries) {
      if (e.status === "open" && pick(e)) {
        e.status = "fixed";
        n++;
      }
    }
    if (n) this.changed();
    return n;
  }

  /** The compiler's current errors for a file: new ones open, missing ones close. */
  syncCompile(
    path: string,
    current: { code?: string; message: string; line: number; col: number }[],
  ): void {
    const keys = new Set(current.map((c) => `${c.code ?? ""}\u0001${c.message}`));
    this.resolve(
      (e) =>
        e.source === "compile" && e.path === path && !keys.has(`${e.code ?? ""}\u0001${e.message}`),
    );
    for (const c of current) this.add({ source: "compile", severity: "error", path, ...c });
  }

  /** After an edit: conversion entries whose Glot line is no longer in the file close. */
  syncText(path: string, text: string): void {
    const lines = new Set(text.split("\n").map((l) => l.trim()));
    this.resolve(
      (e) => e.source === "convert" && e.path === path && !!e.snippet && !lines.has(e.snippet),
    );
  }

  clearFixed(): void {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.status === "open");
    if (this.entries.length !== before) this.changed();
  }

  private changed(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.entries));
    } catch {
      // storage full or blocked: the log still works for this page
    }
    for (const l of this.listeners) l();
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** A plain-text report of one entry, for the AI assistant or to copy into a bug report. */
export function describeEntry(e: ErrorEntry): string {
  const where = e.path ? `${e.path}${e.line ? `:${e.line}${e.col ? `:${e.col}` : ""}` : ""}` : "";
  return [
    `[${e.source}] ${e.code ?? ""} ${e.message}`.replace(/\s+/g, " ").trim(),
    where,
    e.snippet ? `line: ${e.snippet}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
