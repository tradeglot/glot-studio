// The assistant's dictionary, ported
// from the phone app's word reader: three layers, the person's own words first, then built-in
// Vietnamese words, then trading words. A word means a symbol (vàng → XAUUSD) or one plain action
// (múc → BUY). The person's words live in TradeGlot ID when signed in (`/api/account/lexicon`),
// else in this browser (`glot.lexicon.v1`). Matching ignores case and accents.

export type Layer = "yours" | "vi" | "trading";
export type WordKind = "symbol" | "action";
/** Actions the reader knows. Only `SAVABLE_ACTIONS` can be saved in a person's layer (ID's list). */
export type Action =
  "BUY" | "SELL" | "CLOSE_ALL" | "CLOSE_HALF" | "CANCEL_PENDING" | "SIGNAL" | "STOP" | "TARGET";
export const SAVABLE_ACTIONS: readonly Action[] = [
  "BUY",
  "SELL",
  "CLOSE_ALL",
  "CANCEL_PENDING",
  "SIGNAL",
];

export interface Word {
  word: string;
  kind: WordKind;
  meaning: string;
  layer: Layer;
  /** When the person saved it (their layer only). */
  at?: number;
}

export const LOCAL_KEY = "glot.lexicon.v1";
export const MAX_WORD_LENGTH = 40;
export const MAX_WORDS = 500;

const sym = (word: string, meaning: string, layer: Layer): Word => ({
  word,
  kind: "symbol",
  meaning,
  layer,
});
const act = (word: string, meaning: Action, layer: Layer): Word => ({
  word,
  kind: "action",
  meaning,
  layer,
});

/** Built-in words, reviewed by TradeGlot: Vietnamese first, then trading words. */
export const BUILT_IN: readonly Word[] = [
  sym("vàng", "XAUUSD", "vi"),
  sym("bạc", "XAGUSD", "vi"),
  sym("bít", "BTCUSDT", "vi"),
  sym("ê thờ", "ETHUSDT", "vi"),
  sym("ơ rô", "EURUSD", "vi"),
  sym("bảng anh", "GBPUSD", "vi"),
  sym("yên nhật", "USDJPY", "vi"),
  act("múc", "BUY", "vi"),
  act("xúc", "BUY", "vi"),
  act("đu", "BUY", "vi"),
  act("xả", "SELL", "vi"),
  act("úp", "SELL", "vi"),
  act("xả hết", "CLOSE_ALL", "vi"),
  act("cắt hết", "CLOSE_ALL", "vi"),
  act("chốt hết", "CLOSE_ALL", "vi"),
  act("thoát hết", "CLOSE_ALL", "vi"),
  act("đóng hết", "CLOSE_ALL", "vi"),
  act("cắt nửa", "CLOSE_HALF", "vi"),
  act("đóng nửa", "CLOSE_HALF", "vi"),
  act("chốt nửa", "CLOSE_HALF", "vi"),
  act("hủy hết", "CANCEL_PENDING", "vi"),
  act("hủy chờ", "CANCEL_PENDING", "vi"),
  act("kèo", "SIGNAL", "vi"),
  act("tín hiệu", "SIGNAL", "vi"),
  act("cắt lỗ", "STOP", "vi"),
  act("dừng lỗ", "STOP", "vi"),
  act("chốt lời", "TARGET", "vi"),
  act("chốt", "TARGET", "vi"),
  sym("gold", "XAUUSD", "trading"),
  sym("xau", "XAUUSD", "trading"),
  sym("silver", "XAGUSD", "trading"),
  sym("xag", "XAGUSD", "trading"),
  sym("bitcoin", "BTCUSDT", "trading"),
  sym("btc", "BTCUSDT", "trading"),
  sym("ether", "ETHUSDT", "trading"),
  sym("ethereum", "ETHUSDT", "trading"),
  sym("eth", "ETHUSDT", "trading"),
  sym("sol", "SOLUSDT", "trading"),
  sym("solana", "SOLUSDT", "trading"),
  sym("bnb", "BNBUSDT", "trading"),
  sym("xrp", "XRPUSDT", "trading"),
  sym("doge", "DOGEUSDT", "trading"),
  sym("euro", "EURUSD", "trading"),
  sym("pound", "GBPUSD", "trading"),
  sym("yen", "USDJPY", "trading"),
  act("vào long", "BUY", "trading"),
  act("vào short", "SELL", "trading"),
  act("flat", "CLOSE_ALL", "trading"),
  act("close all", "CLOSE_ALL", "trading"),
  act("close half", "CLOSE_HALF", "trading"),
  act("cancel all", "CANCEL_PENDING", "trading"),
  act("signal", "SIGNAL", "trading"),
  act("sl", "STOP", "trading"),
  act("stop loss", "STOP", "trading"),
  act("tp", "TARGET", "trading"),
  act("take profit", "TARGET", "trading"),
  act("target", "TARGET", "trading"),
];

/** The plain words an action becomes when a text is expanded (what `command.ts` reads). */
const PLAIN: Record<Action, string> = {
  BUY: "buy",
  SELL: "sell",
  CLOSE_ALL: "close all",
  CLOSE_HALF: "close half",
  CANCEL_PENDING: "cancel all",
  SIGNAL: "signal",
  STOP: "sl",
  TARGET: "tp",
};

/** Lower case, no accents (đ → d), only letters, digits, `.`, `,` and `%`, single spaces. */
export function norm(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9.,%]+/g, " ")
    .replace(/(^|\s)[.,]+|[.,]+(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A word as stored: NFC, lower case, trimmed, single spaces; null when empty or too long. */
export function cleanWord(word: string): string | null {
  const w = word.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
  if (!w || [...w].length > MAX_WORD_LENGTH || /[\p{Cc}\p{Cf}/]/u.test(w)) return null;
  return w;
}

/** A symbol code as the reader writes it: `XAUUSD`, `BTCUSDT`. */
export function isSymbolCode(s: string): boolean {
  return /^[A-Z0-9:._-]{1,30}$/.test(s);
}

const looksLikePair = (code: string) => /^[A-Z]{3,5}USDT?$/.test(code) || /^[A-Z]{6}$/.test(code);

/**
 * The symbol a text names, or null. The longest phrase wins; the person's words beat built-in
 * ones of the same length. A code typed as is (`xauusd`) counts when it is known or looks like a
 * pair.
 */
export function symbolIn(
  words: readonly Word[],
  text: string,
  known: ReadonlySet<string> = new Set(),
): string | null {
  const t = ` ${norm(text)} `;
  let best: { w: string; s: string } | null = null;
  for (const e of words) {
    if (e.kind !== "symbol") continue;
    const w = norm(e.word);
    if (w && t.includes(` ${w} `) && (!best || w.length > best.w.length))
      best = { w, s: e.meaning };
  }
  if (best) return best.s;
  for (const tok of t.trim().split(" ")) {
    const code = tok.toUpperCase();
    if (/^[A-Z]/.test(code) && (known.has(code) || (code.length >= 6 && looksLikePair(code))))
      return code;
  }
  return null;
}

/**
 * Short buy and sell words that read like everyday words once the accents are gone: "dư" is not
 * "đu", "mức" is not "múc", "bạn" is not "bán". In a text typed without
 * accents they still count, except those in `ACCENT_ONLY` ("du", and the English "up").
 */
const SIDE_WORDS = new Map(
  ["đu", "úp", "múc", "xúc", "xả", "bán", "mua"].map((w) => [norm(w), w] as const),
);
const ACCENT_ONLY = new Set(["du", "up"]);
/** Put after such a word so that nothing reads it as buy or sell. */
const NOT_SIDE = "qzq";

/** Letters and accents of a word, wherever the accent is typed ("huỷ" = "hủy"). */
const spelling = (w: string) =>
  [...w.toLowerCase().replace(/đ/g, "d\u0335").normalize("NFD")].sort().join("");

function markLookalikes(words: readonly Word[], text: string): string {
  // In a text with accents, a word without them is meant so: "còn xa" (far) is not "xả".
  const plain = !/[^a-z\P{L}]/iu.test(text);
  const own = new Set(words.filter((e) => e.layer === "yours").map((e) => norm(e.word)));
  return text.normalize("NFC").replace(/\p{L}+/gu, (w: string, at: number, all: string) => {
    const k = norm(w);
    const real = SIDE_WORDS.get(k);
    if (!real || own.has(k) || spelling(w) === spelling(real)) return w;
    const after = norm(all.slice(at + w.length));
    // "bản 0.01 vàng": speech recognizers often miss this accent.
    if (k === "ban" && /^\d/.test(after)) return w;
    const bare = /^[a-z]+$/i.test(w) && !ACCENT_ONLY.has(k) && (plain || /^\d/.test(after));
    const level = k === "muc" && /^(tieu|ho tro|khang cu|gia|rui ro)\b/.test(after);
    return bare && !level ? w : w + NOT_SIDE;
  });
}

/**
 * The text normalized, with action words replaced by their plain words, longest phrase first.
 * `forSide` keeps the mark on words that only look like buy or sell.
 */
export function expand(words: readonly Word[], text: string, forSide = false): string {
  let t = ` ${norm(markLookalikes(words, text))} `;
  const acts = words
    .filter((e) => e.kind === "action" && e.meaning in PLAIN)
    .map((e) => ({ w: norm(e.word), to: PLAIN[e.meaning as Action] }))
    .filter((e) => e.w)
    .sort((a, b) => b.w.length - a.w.length);
  for (const e of acts) t = t.split(` ${e.w} `).join(` ${e.to} `);
  if (!forSide) t = t.replaceAll(NOT_SIDE, "");
  return t.replace(/\s+/g, " ").trim();
}

/** Words the reader understands without the dictionary (normalized). */
const KNOWN = new Set(
  (
    "buy sell long short mua ban gia price quote bao nhieu close dong het all half nua " +
    "cancel huy cho pending signal partner sl tp lot lots lo stop loss limit gioi han " +
    "entry order lenh take profit target points point pts pip pips dollars usd"
  ).split(" "),
);
/** Filler people add when they talk or type, English and Vietnamese (normalized). */
const FILLER = new Set(
  (
    "cho toi minh em anh chi di nhe nha voi cai con ma la thi va o a oi nao luon ngay giup " +
    "xem vao ra nua them mot hai ba bon nam gi the nay kia day do vay roi khong co duoc can " +
    "muon hay de tai tu hom sao the nao bay gio luc please pls me i want to a an the of for at " +
    "on in my now today how what is s and with of please show tell about"
  ).split(" "),
);

/** The first run of words that no layer knows, as typed (lower case, accents kept), or null.
 * Numbers and filler count as known. */
export function unknownIn(
  words: readonly Word[],
  text: string,
  known: ReadonlySet<string> = new Set(),
): string | null {
  const vocab = new Set<string>();
  for (const e of words) for (const w of norm(e.word).split(" ")) vocab.add(w);
  for (const s of known) vocab.add(s.toLowerCase());
  const isKnown = (w: string) =>
    !w ||
    /^[\d.,%]+$/.test(w) ||
    KNOWN.has(w) ||
    FILLER.has(w) ||
    vocab.has(w) ||
    looksLikePair(w.toUpperCase());
  const run: string[] = [];
  for (const raw of text.split(/\s+/)) {
    const parts = norm(raw).split(" ");
    if (!parts.every(isKnown)) run.push(raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""));
    else if (run.length) break;
  }
  return run.length ? cleanWord(run.join(" ")) : null;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** What the lexicon needs from TradeGlot ID; `null` while signed out. */
export interface LexiconApi {
  list(): Promise<{ word: string; kind: WordKind; meaning: string; updatedAt?: number }[]>;
  put(word: string, kind: WordKind, meaning: string): Promise<void>;
  remove(word: string): Promise<void>;
}

/** Checks a new word of the person's layer; returns an error key or null. */
export function checkWord(word: string, kind: WordKind, meaning: string): string | null {
  if (!cleanWord(word)) return "word";
  if (kind === "symbol") return isSymbolCode(meaning.toUpperCase()) ? null : "symbol";
  return SAVABLE_ACTIONS.includes(meaning as Action) ? null : "action";
}

function readLocal(storage: StorageLike | null): Word[] {
  try {
    const raw = JSON.parse(storage?.getItem(LOCAL_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (e): e is { word: string; kind: WordKind; meaning: string; at?: number } =>
          typeof e?.word === "string" &&
          (e.kind === "symbol" || e.kind === "action") &&
          typeof e.meaning === "string" &&
          checkWord(e.word, e.kind, e.meaning) === null,
      )
      .map((e) => ({ word: e.word, kind: e.kind, meaning: e.meaning, layer: "yours", at: e.at }));
  } catch {
    return [];
  }
}

/** The three layers with the person's own words, kept in step with ID or this browser. */
export class Lexicon {
  private own: Word[];
  private api: LexiconApi | null = null;
  private readonly subs = new Set<() => void>();

  constructor(private readonly storage: StorageLike | null) {
    this.own = readLocal(storage);
  }

  /** The person's words, newest first. */
  get mine(): readonly Word[] {
    return this.own;
  }

  get signedIn(): boolean {
    return this.api !== null;
  }

  /** Every layer: the person's words, then Vietnamese, then trading words. */
  all(): Word[] {
    return [...this.own, ...BUILT_IN];
  }

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  /** Signed in: the person's words come from ID from now on. A failure keeps the local words. */
  async useAccount(api: LexiconApi): Promise<void> {
    const words = await api.list();
    this.api = api;
    this.own = words
      .filter((e) => checkWord(e.word, e.kind, e.meaning) === null)
      .map((e) => ({ ...e, layer: "yours" as const, at: e.updatedAt }));
    this.emit();
  }

  /** Saves or replaces one of the person's words. Throws when ID refuses it. */
  async add(word: string, kind: WordKind, meaning: string): Promise<Word> {
    const w = cleanWord(word);
    const m = kind === "symbol" ? meaning.trim().toUpperCase() : meaning;
    if (!w || checkWord(w, kind, m)) throw new Error("invalid_word");
    if (!this.api && !this.own.some((e) => e.word === w) && this.own.length >= MAX_WORDS)
      throw new Error("too_many_words");
    await this.api?.put(w, kind, m);
    const entry: Word = { word: w, kind, meaning: m, layer: "yours", at: Date.now() };
    this.own = [entry, ...this.own.filter((e) => e.word !== w)];
    this.persist();
    return entry;
  }

  async remove(word: string): Promise<void> {
    await this.api?.remove(word);
    this.own = this.own.filter((e) => e.word !== word);
    this.persist();
  }

  private persist(): void {
    if (!this.api) {
      try {
        const keep = this.own.map(({ word, kind, meaning, at }) => ({ word, kind, meaning, at }));
        this.storage?.setItem(LOCAL_KEY, JSON.stringify(keep));
      } catch {
        // storage full or blocked: the word lives on for this visit
      }
    }
    this.emit();
  }

  private emit(): void {
    for (const fn of this.subs) fn();
  }
}
