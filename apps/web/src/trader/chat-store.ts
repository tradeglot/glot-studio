// Messages of the assistant chat (C11), kept in this browser under `glot.trader.chat.v1`, last 200.
// A message may carry a draft card (an order, a close or a cancel to hold) or word chips (the
// assistant asking what an unknown word means). Cards are data; the view draws them.
import type { Timeframe } from "@glot-studio/data-feed";
import type { AnswerReport } from "./answer-report";
import type { OrderCommand } from "./command";
import type { PriceWatchPlan } from "./price-watch";

export const CHAT_KEY = "glot.trader.chat.v1";
export const CHAT_MAX = 200;

export type Card =
  | { kind: "order"; order: OrderCommand; state?: "sent" }
  | { kind: "close"; symbol: string | null; fraction: 1 | 0.5; state?: "done" }
  | { kind: "cancel"; state?: "done" }
  /** A background watch to start with a hold (`watch.ts`); `note` is the outcome shown after. */
  | { kind: "watch"; symbol: string; tf: Timeframe; state?: "done"; note?: string }
  /** "At 4,080 buy": a server price alert with an order draft (`price-watch.ts`), started with a hold. */
  | { kind: "priceWatch"; plan: PriceWatchPlan; lots: number; state?: "done"; note?: string };

export interface Chips {
  /** The word asked about, as typed (normalized). */
  word: string;
  /** Up to three candidate symbols. */
  symbols: string[];
  /** The command to read again once the word is learned. */
  text: string;
  done?: boolean;
}

export interface Message {
  id: number;
  who: "me" | "assistant";
  text: string;
  at: number;
  card?: Card;
  chips?: Chips;
  /** A symbol the reply shows on a small chart in the chat (and offers to open on the chart). */
  chart?: string;
  /** Timeframe of that small chart. */
  tf?: Timeframe;
  /** A report card (numbers, chart with levels, tables, analysis, news) under the reply. */
  report?: AnswerReport;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const isMessage = (m: unknown): m is Message => {
  const x = m as Message;
  return (
    Boolean(x) &&
    typeof x.id === "number" &&
    (x.who === "me" || x.who === "assistant") &&
    typeof x.text === "string" &&
    typeof x.at === "number"
  );
};

export class ChatStore {
  private list: Message[];
  private next: number;

  constructor(private readonly storage: StorageLike | null) {
    this.list = this.read();
    this.next = Math.max(0, ...this.list.map((m) => m.id)) + 1;
  }

  get messages(): readonly Message[] {
    return this.list;
  }

  /** Adds a message (oldest dropped past 200) and returns it. */
  add(m: Omit<Message, "id" | "at">): Message {
    const msg: Message = { ...m, id: this.next++, at: Date.now() };
    this.list = [...this.list, msg].slice(-CHAT_MAX);
    this.save();
    return msg;
  }

  /** Saves a change made to a message in place (a card sent, chips answered). */
  touch(): void {
    this.save();
  }

  private read(): Message[] {
    try {
      const raw = JSON.parse(this.storage?.getItem(CHAT_KEY) ?? "[]") as unknown;
      return Array.isArray(raw) ? raw.filter(isMessage).slice(-CHAT_MAX) : [];
    } catch {
      return [];
    }
  }

  private save(): void {
    try {
      this.storage?.setItem(CHAT_KEY, JSON.stringify(this.list));
    } catch {
      // storage full or blocked: the chat lives on for this visit
    }
  }
}
