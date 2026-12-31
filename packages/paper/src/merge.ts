// Joins two copies of the paper account that changed apart: this browser, and TradeGlot ID where the
// phone app and the paper bots write too. Pure. What this browser did since `base` (the copy both
// last agreed on) is done again on `theirs`: an order closed on both sides counts once (theirs), a
// new order gets a new number when theirs is taken, a moved stop or target is kept. Without a base
// (first time together) this browser's orders and results are added. The journal is not joined here:
// `PaperAccount.restore` adds the entries it lacks. The phone app follows the same rules.
import { round2, utcDay } from "./prices";
import { freshState, type PaperState } from "./store";
import { START_BALANCE, type Closed, type Pending, type Position } from "./types";

/** `uid` marks an order made on the phone, whatever number it has by now. */
type Order = (Position | Pending | Closed) & { uid?: string };

/** A copy trimmed to fit keeps at least this many results (`syncBlob`). */
const KEPT_RESULTS = 50;

const all = (s: PaperState): Order[] => [...s.positions, ...s.pending, ...s.history];
const byId = <T extends { id: number }>(list: T[], id: number) => list.find((x) => x.id === id);
const closeKey = (h: Closed) => `${h.id}|${h.closedAt}|${h.lots}`;
const identity = (o: Order) =>
  o.uid ?? `${o.id}|${o.symbol}|${"openedAt" in o ? o.openedAt : o.placedAt}`;

/** Copies what changed on `mine` since `old` to `at`, for the listed levels. */
function moveLevels<T extends object>(mine: T, old: T, at: T, keys: (keyof T)[]): void {
  for (const k of keys) if (mine[k] !== old[k]) at[k] = mine[k];
}

/** Numbers for this browser's new orders in the joined account; the same order keeps one number. */
function numbering(out: PaperState): (id: number) => number {
  const given = new Map<number, number>();
  const used = new Set(all(out).map((x) => x.id));
  // Numbers below this may already name an order there, even one no longer listed.
  const taken = out.seq;
  return (id) => {
    let n = given.get(id);
    if (n === undefined) {
      n = id < taken || used.has(id) ? Math.max(out.seq, ...[...used].map((x) => x + 1)) : id;
      given.set(id, n);
      used.add(n);
      out.seq = Math.max(out.seq, n + 1);
    }
    return n;
  };
}

/** Closes on `mine` that `was` and `out` do not hold, oldest first. */
function newCloses(was: PaperState, mine: PaperState, out: PaperState): Closed[] {
  // Results older than the oldest of a trimmed copy were cut from it, not made since.
  const floor = was.history.length >= KEPT_RESULTS ? was.history[0]!.closedAt : -Infinity;
  const seen = new Set([...was.history, ...out.history].map(closeKey));
  return mine.history
    .filter((h) => h.closedAt >= floor && !seen.has(closeKey(h)))
    .sort((a, b) => a.closedAt - b.closedAt);
}

/** Closes made here, on what is still open there, so a stop hit on two devices is not paid twice. */
function applyClose(out: PaperState, h: Closed): void {
  const p = byId(out.positions, h.id);
  if (!p) return;
  const lots = Math.min(p.lots, h.lots);
  const pnl = lots === h.lots ? h.pnl : round2((h.pnl * lots) / h.lots);
  out.history.push({ ...h, lots, pnl });
  out.balance = round2(out.balance + pnl);
  const rest = round2(p.lots - lots);
  if (rest > 0) p.lots = rest;
  else out.positions = out.positions.filter((x) => x !== p);
}

/**
 * Results on `mine` that `mergeAccounts` leaves out because the order was already closed whole on
 * `theirs` (a paper bot closed it while this browser had an old copy). Their journal lines go too.
 */
export function uncountedCloses(mine: PaperState, theirs: PaperState | null): Closed[] {
  if (!theirs) return [];
  const counted = new Set(theirs.history.map(closeKey));
  const closed = new Set(theirs.history.map(identity));
  const open = new Set(theirs.positions.map(identity));
  return mine.history.filter(
    (h) => !counted.has(closeKey(h)) && closed.has(identity(h)) && !open.has(identity(h)),
  );
}

/**
 * True when `theirs` holds results or open orders from before today that neither `base` nor `mine`
 * knew: the day's start written here was measured without them, and would show them as today's.
 */
function missedOld(
  base: PaperState | null,
  mine: PaperState,
  theirs: PaperState | null,
  now: number,
): boolean {
  if (!theirs) return false;
  if (!base) return all(theirs).length > 0 || theirs.balance !== START_BALANCE;
  const day = utcDay(now);
  const closed = new Set([...base.history, ...mine.history].map(closeKey));
  const open = new Set([...base.positions, ...mine.positions, ...mine.history].map(identity));
  return (
    theirs.history.some((h) => utcDay(h.closedAt) < day && !closed.has(closeKey(h))) ||
    theirs.positions.some((p) => utcDay(p.openedAt) < day && !open.has(identity(p)))
  );
}

/** Day start, peak and daily equity points; none from before a reset made elsewhere. */
function joinMarks(
  base: PaperState | null,
  mine: PaperState,
  out: PaperState,
  missed: boolean,
): void {
  const restarted = base && ((base.peak ?? 0) > (out.peak ?? 0) || (base.day && !out.day));
  if (restarted) return;
  // Not taken when it missed older results: `dayStartEquity` then works it out from the joined account.
  if (mine.day && !missed && (!out.day || out.day.key < mine.day.key)) out.day = { ...mine.day };
  if ((mine.peak ?? 0) > (out.peak ?? 0)) out.peak = mine.peak;
  const known = new Set((out.days ?? []).map((d) => d.day));
  const extra = (mine.days ?? []).filter((d) => !known.has(d.day));
  if (extra.length)
    out.days = [...(out.days ?? []), ...extra].sort((a, b) => a.day.localeCompare(b.day));
}

/** First time together: what the lists do not show of this browser's balance counts too. */
function addOldResults(mine: PaperState, out: PaperState, now: number): void {
  const sum = (list: Closed[]) => list.reduce((s, h) => s + h.pnl, 0);
  const today = mine.history.filter((h) => utcDay(h.closedAt) === utcDay(now));
  const made = mine.balance - START_BALANCE;
  out.balance = round2(out.balance + made - sum(mine.history));
  // Money made or lost before today is not today's result.
  if (out.day) out.day.startEquity = round2(out.day.startEquity + made - sum(today));
}

/** The joined account; `theirs` null: nothing is saved there (any more). */
export function mergeAccounts(
  base: PaperState | null,
  mine: PaperState,
  theirs: PaperState | null,
  now: number,
): PaperState {
  const was = structuredClone(base ?? freshState());
  const out = structuredClone(theirs ?? { ...freshState(mine.rules), seq: base ? mine.seq : 1 });
  const closes = newCloses(was, mine, out);
  // An order of this browser that already reached the account (the answer to that save was lost)
  // is not new: from now on it is compared with the copy there.
  const old = new Set(all(was).map(identity));
  const unsaved = new Set(all(mine).map(identity));
  const arrived = (o: Order) => unsaved.has(identity(o)) && !old.has(identity(o));
  was.positions.push(...structuredClone(out.positions.filter(arrived)));
  was.pending.push(...structuredClone(out.pending.filter(arrived)));
  was.history.push(...structuredClone(out.history.filter(arrived)));

  const known = new Set(all(was).map((x) => x.id));
  const numberOf = numbering(out);

  for (const o of mine.pending) {
    const before = byId(was.pending, o.id);
    const at = byId(out.pending, o.id);
    if (!before && !known.has(o.id)) out.pending.push({ ...o, id: numberOf(o.id) });
    else if (before && at) moveLevels(o, before, at, ["price", "sl", "tp"]);
  }
  // Waiting there, gone here: filled here (the fill counts) or cancelled here.
  const filled = new Set<number>();
  for (const o of was.pending) {
    if (byId(mine.pending, o.id) || !byId(out.pending, o.id)) continue;
    out.pending = out.pending.filter((x) => x.id !== o.id);
    if (byId(mine.positions, o.id) || byId(closes, o.id)) filled.add(o.id);
  }
  for (const p of mine.positions) {
    const before = byId(was.positions, p.id);
    const at = byId(out.positions, p.id);
    if (filled.has(p.id)) out.positions.push({ ...p });
    else if (!known.has(p.id)) out.positions.push({ ...p, id: numberOf(p.id) });
    else if (before && at) moveLevels(p, before, at, ["sl", "tp"]);
  }
  for (const h of closes) {
    if (known.has(h.id) && !filled.has(h.id)) {
      applyClose(out, h);
      continue;
    }
    out.history.push({ ...h, id: known.has(h.id) ? h.id : numberOf(h.id) });
    out.balance = round2(out.balance + h.pnl);
    // Made here on an earlier day: not part of the day that already started there.
    if (base && out.day?.key === utcDay(now) && utcDay(h.closedAt) < out.day.key)
      out.day.startEquity = round2(out.day.startEquity + h.pnl);
  }
  out.history.sort((a, b) => a.closedAt - b.closedAt);
  if (!base) addOldResults(mine, out, now);
  joinMarks(base, mine, out, missedOld(base, mine, theirs, now));
  return out;
}
