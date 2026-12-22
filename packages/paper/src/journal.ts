// Append-only journal. There is no method to change or remove an entry, by design.

import type { JournalEntry } from "./types";

export type NewEntry = Omit<JournalEntry, "id">;

export class Journal {
  readonly #entries: JournalEntry[] = [];
  #nextId = 1;

  constructor(entries: readonly JournalEntry[] = []) {
    for (const e of entries) {
      this.#entries.push(Object.freeze({ ...e }));
      this.#nextId = Math.max(this.#nextId, e.id + 1);
    }
  }

  /** Add an entry at the end; returns it with its id. */
  append(entry: NewEntry): JournalEntry {
    const stored = Object.freeze({ ...entry, id: this.#nextId++ });
    this.#entries.push(stored);
    return stored;
  }

  /** Every entry, oldest first, as a frozen copy. */
  entries(): readonly JournalEntry[] {
    return Object.freeze([...this.#entries]);
  }

  get size(): number {
    return this.#entries.length;
  }
}

const keyOf = (e: JournalEntry) => `${e.at}|${e.kind}|${e.ref ?? ""}|${e.text}`;

/**
 * `mine` followed by the entries of `theirs` it lacks (same time, kind, ref and text), oldest
 * first, numbered after `mine`. Used when another device's saved account arrives: nothing goes.
 */
export function mergeJournals(
  mine: readonly JournalEntry[],
  theirs: readonly JournalEntry[],
): JournalEntry[] {
  const seen = new Set(mine.map(keyOf));
  let next = mine.reduce((m, e) => Math.max(m, e.id), 0) + 1;
  const extra = theirs
    .filter((e) => !seen.has(keyOf(e)))
    .sort((a, b) => a.at - b.at)
    .map((e) => ({ ...e, id: next++ }));
  return [...mine, ...extra];
}
