// The account in use: paper, or one of the person's own accounts (`own-accounts.ts`). The picker in the
// top bar changes it; the ticket, the order lists and the Portfolio show the one in use. Its figures are
// read again while the page is on screen. A demo order is sent once, with a reference made for that press:
// while an answer is missing the person is told to look at the positions, never to try again. A real
// order is never sent from here: only its signing page on TradeGlot ID is opened.
import { AccountError, type accountApi } from "../account/api";
import type { MessageKey } from "../i18n";
import type { StorageLike } from "./alerts";
import { mt5Error, outcomeKey, parseMt5Live, parseMt5Login, parseMt5Outcome } from "./mt5-login";
import {
  fromMt5,
  fromPass,
  fromVenues,
  joinAccounts,
  liveFromMt5,
  liveFromPass,
  liveFromVenue,
  parseMt5History,
  parseQuotes,
  rulesKey,
  type OwnAccount,
  type OwnAction,
  type OwnAsset,
  type OwnClosed,
  type OwnLive,
  type OwnQuote,
} from "./own-accounts";
import { parsePassAccounts, parsePassHistory, passError } from "./pass-accounts";

export const ACTIVE_KEY = "glot.trader.account";
/** How often each kind of account is read. MT5 signs in to the broker for every read. */
const READ_MS = { mt5: 15_000, fxbookcopy: 3_000, other: 60_000 } as const;
const QUOTE_MS = 15_000;
/** MT5 servers stop giving the history when asked often. */
export const HISTORY_MS = 600_000;

export interface SendResult {
  done: boolean;
  text: MessageKey;
  code: number | null;
}

export interface ActiveDeps {
  api: typeof accountApi;
  signedIn: () => Promise<boolean>;
  storage: StorageLike | null;
  now?: () => number;
  /** False while the page is hidden: nothing is read. */
  visible?: () => boolean;
}

export class ActiveAccount {
  /** Every account of the person's own, demo first; empty when signed out. */
  accounts: OwnAccount[] = [];
  /** True once the list was read (or the person is signed out). */
  known = false;
  live: OwnLive | null = null;
  readAt: number | null = null;
  error: MessageKey | null = null;
  historyError: MessageKey | null = null;
  /** The person's own orders here follow no money rule; null until TradeGlot ID said. */
  handFree: boolean | null = null;
  quote: OwnQuote | null = null;
  busy = false;
  private key: string | null;
  private assets = new Map<string, OwnAsset[]>();
  private readonly histories = new Map<string, { at: number; closed: OwnClosed[] | null }>();
  private readonly subs = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private quoteTimer: ReturnType<typeof setTimeout> | undefined;
  private quoted: string | null = null;
  private turn = 0;
  private readonly now: () => number;
  private readonly visible: () => boolean;

  constructor(private readonly deps: ActiveDeps) {
    this.now = deps.now ?? (() => Date.now());
    this.visible = deps.visible ?? (() => true);
    this.key = this.saved();
  }

  /** The account in use, or null for paper. */
  get current(): OwnAccount | null {
    return this.accounts.find((a) => a.key === this.key) ?? null;
  }

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  /** Uses this account from now on; null for paper. */
  choose(key: string | null): void {
    if (key !== null && !this.accounts.some((a) => a.key === key)) return;
    if (key === this.key) return;
    this.key = key;
    try {
      this.deps.storage?.setItem(ACTIVE_KEY, key ?? "");
    } catch {
      // not remembered this time
    }
    this.start();
  }

  /** Reads the list of accounts. A list that cannot be read keeps what is known. */
  async reload(): Promise<void> {
    if (!(await this.deps.signedIn())) {
      this.known = true;
      this.accounts = [];
      return this.emit();
    }
    const read = async (path: string) => {
      try {
        return { body: await this.deps.api(path) };
      } catch {
        return null;
      }
    };
    const [mt5, pass, values] = await Promise.all([
      read("account/mt5-accounts"),
      read("account/pass-accounts"),
      read("account/venue-values"),
    ]);
    const kept = (venues: readonly string[]) =>
      this.accounts.filter((a) => venues.includes(a.venue));
    const was = this.current?.key;
    const venues = values ? fromVenues(values.body) : null;
    if (venues) this.assets = venues.assets;
    this.accounts = joinAccounts(
      mt5 ? fromMt5(parseMt5Login(mt5.body).accounts) : kept(["mt5"]),
      pass ? fromPass(parsePassAccounts(pass.body)) : kept(["fxbookcopy"]),
      venues ? venues.accounts : kept(["other", "fxbookcopy"]),
    );
    this.known = true;
    // A changed account in use (first read, or gone) starts over; else only the list is new.
    if (this.current?.key !== was) this.start();
    else this.emit();
  }

  /** Reads the account in use now and keeps reading it. */
  private start(): void {
    this.turn++;
    clearTimeout(this.timer);
    clearTimeout(this.quoteTimer);
    this.live = this.quote = this.readAt = this.error = this.historyError = this.handFree = null;
    this.quoted = null;
    this.emit();
    if (!this.current) return;
    void this.loop(this.turn);
    void this.readRules(this.turn);
  }

  private async loop(turn: number): Promise<void> {
    if (this.visible() && !this.busy) await this.read(turn);
    const a = this.current;
    if (turn !== this.turn || !a) return;
    // A changed password would only be refused again, and a broker may lock the account for it.
    if (this.error === "acct.mt5login.err.mt5_wrong_password") return;
    this.timer = setTimeout(() => void this.loop(turn), READ_MS[a.venue]);
  }

  private async read(turn: number): Promise<void> {
    const a = this.current;
    if (!a) return;
    let live: OwnLive | null = null;
    let error: MessageKey | null = null;
    try {
      if (a.venue === "mt5") {
        const l = parseMt5Live(await this.deps.api(`account/mt5-accounts/${a.id}`));
        live = l && liveFromMt5(l, this.histories.get(a.key)?.closed ?? null);
        if (!l) error = mt5Error("");
      } else if (a.venue === "fxbookcopy") {
        const path = `account/real/fxbookcopy/history?account=${encodeURIComponent(a.id)}`;
        const h = parsePassHistory(await this.deps.api(path));
        live = h && liveFromPass(h);
        if (!h) error = passError("");
      } else live = await this.venue(a);
    } catch (e) {
      const code = e instanceof AccountError ? e.code : "";
      error = a.venue === "mt5" ? mt5Error(code) : passError(code);
    }
    if (turn !== this.turn) return;
    if (live) {
      this.live = live; // the last figures stay when a read fails
      this.readAt = this.now();
    }
    this.error = error;
    this.emit();
  }

  private async venue(a: OwnAccount): Promise<OwnLive | null> {
    // The first showing uses what came with the list.
    if (this.live || !this.assets.has(a.key)) {
      const v = fromVenues(await this.deps.api("account/venue-values"));
      this.assets = v.assets;
      const next = v.accounts.find((x) => x.key === a.key);
      if (next) a = next;
    }
    return liveFromVenue(a, this.assets.get(a.key) ?? []);
  }

  /** Closed orders of the MT5 account in use; asked at most every ten minutes. */
  async loadHistory(): Promise<void> {
    const a = this.current;
    if (a?.venue !== "mt5") return;
    const had = this.histories.get(a.key);
    if (had && this.now() - had.at < HISTORY_MS) return;
    this.histories.set(a.key, { at: this.now(), closed: had?.closed ?? null });
    let error: MessageKey | null = null;
    try {
      const body = await this.deps.api(`account/mt5-accounts/${a.id}/history`);
      const closed = parseMt5History(body);
      if (closed) this.histories.set(a.key, { at: this.now(), closed });
      else error = mt5Error("mt5_history_busy");
    } catch (e) {
      error = mt5Error(e instanceof AccountError ? e.code : "");
    }
    if (this.current?.key !== a.key) return;
    this.historyError = error;
    if (this.live) this.live = { ...this.live, closed: this.histories.get(a.key)!.closed };
    this.emit();
  }

  /** Keeps the MT5 server's own price of `symbol` coming; null stops it. */
  watch(symbol: string | null): void {
    const a = this.current;
    const want = a?.venue === "mt5" ? symbol : null;
    if (want === this.quoted) return;
    this.quoted = want;
    this.quote = null;
    clearTimeout(this.quoteTimer);
    if (!a || !want) return;
    const ask = async () => {
      if (this.visible()) {
        let got: OwnQuote | null = null;
        try {
          const q = encodeURIComponent(want);
          const body = await this.deps.api(`account/mt5-accounts/${a.id}/quotes?symbols=${q}`);
          got = parseQuotes(body)[0] ?? {
            symbol: want,
            bid: null,
            ask: null,
            at: null,
            unit: null,
          };
        } catch {
          got = this.quote; // the last price stays, with its time
        }
        if (this.quoted !== want || this.current?.key !== a.key) return;
        this.quote = got;
        this.emit();
      }
      this.quoteTimer = setTimeout(() => void ask(), QUOTE_MS);
    };
    void ask();
  }

  private async readRules(turn: number): Promise<void> {
    const a = this.current;
    if (!a?.trades || a.money !== "real") return;
    try {
      const path = `account/money-rules?account=${encodeURIComponent(rulesKey(a))}`;
      const r = await this.deps.api<{ handFree?: unknown }>(path);
      if (turn !== this.turn) return;
      this.handFree = r.handFree === true;
      this.emit();
    } catch {
      // not known: the signing page asks for a stop when the account needs one
    }
  }

  /** The person's own orders on this real account by the money rules, or free of them; false when not saved. */
  async setHandFree(free: boolean): Promise<boolean> {
    const a = this.current;
    if (!a) return false;
    try {
      const path = `account/money-rules/hand?account=${encodeURIComponent(rulesKey(a))}`;
      const r = await this.deps.api<{ handFree?: unknown }>(path, {
        method: "PUT",
        body: { free },
      });
      if (r.handFree !== free) return false;
      if (this.current?.key === a.key) this.handFree = free;
      this.emit();
      return true;
    } catch {
      return false;
    }
  }

  /** Sends one press on an MT5 demo account. A second press while one is on its way does nothing. */
  async send(action: OwnAction, body: object): Promise<SendResult | null> {
    const a = this.current;
    if (this.busy || a?.venue !== "mt5" || a.money !== "demo" || !a.trades) return null;
    this.busy = true;
    this.emit();
    let out: SendResult;
    try {
      const o = parseMt5Outcome(
        await this.deps.api(`account/mt5-accounts/${a.id}/${action}`, {
          method: "POST",
          body: { ref: crypto.randomUUID(), ...body },
        }),
      );
      out = { done: o.state === "done", text: outcomeKey(o), code: o.code };
    } catch (e) {
      // Only a refusal TradeGlot ID names is certain; a lost connection may hide an order that went through.
      const named =
        e instanceof AccountError && /^(mt5_|bad_request|vault_off|signed_out)/.test(e.code);
      out = {
        done: false,
        text: named ? mt5Error((e as AccountError).code) : "acct.mt5login.unknown",
        code: null,
      };
    }
    this.busy = false;
    if (this.current?.key === a.key) await this.read(this.turn);
    return out;
  }

  private saved(): string | null {
    try {
      return this.deps.storage?.getItem(ACTIVE_KEY) || null;
    } catch {
      return null;
    }
  }

  private emit(): void {
    for (const fn of this.subs) fn();
  }
}
