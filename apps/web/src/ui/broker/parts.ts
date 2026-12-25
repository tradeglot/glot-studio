// Small building blocks shared by the Broker workspace sections.
import type { AssistantAsk } from "./assistant";
import type { BrokerDemo } from "../../broker/model";
import { h } from "../dom";
import type { BrokerSection } from "./sections";

type Child = Node | string | null | false;

export interface BrokerContext {
  demo: BrokerDemo;
  go: (section: BrokerSection, view?: string) => void;
  ask: (what: AssistantAsk) => void;
}

/** A section: draws itself into `host`; called again after a change. `view` is a filter to start on. */
export type Render = (host: HTMLElement, ctx: BrokerContext, view?: string) => void;

export const money = (v: number): string =>
  v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** With a sign: + or U+2212. */
export const signed = (v: number, digits: number): string => {
  const abs = Math.abs(v).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return v === 0 ? abs : `${v > 0 ? "+" : "\u2212"}${abs}`;
};

export const dir = (v: number): string => (v > 0 ? "up" : v < 0 ? "down" : "flat");

export function card(title: string, action: Child, ...body: Child[]): HTMLElement {
  return h(
    "section",
    { class: "bk-card", "aria-label": title },
    h("div", { class: "bk-card-head" }, h("h3", {}, title), action),
    h("div", { class: "bk-card-body" }, ...body),
  );
}

export function button(label: string, onclick: () => void, attrs: Record<string, string> = {}) {
  return h("button", { type: "button", class: "btn btn-small", ...attrs, onclick }, label);
}

export function pill(text: string, tone: "plain" | "warn" | "accent" = "plain"): HTMLElement {
  return h("span", { class: "bk-pill", "data-tone": tone }, text);
}

export interface Column {
  label: string;
  num?: boolean;
}

/** A table in a box that scrolls sideways on its own. */
export function table(label: string, columns: readonly Column[], rows: Child[][]): HTMLElement {
  const cls = (i: number) => (columns[i]?.num ? "num" : undefined);
  return h(
    "div",
    { class: "bk-table-wrap", tabindex: "0", role: "region", "aria-label": label },
    h(
      "table",
      { class: "bk-table" },
      h(
        "thead",
        {},
        h("tr", {}, ...columns.map((c, i) => h("th", { scope: "col", class: cls(i) }, c.label))),
      ),
      h(
        "tbody",
        {},
        ...rows.map((r) => h("tr", {}, ...r.map((c, i) => h("td", { class: cls(i) }, c)))),
      ),
    ),
  );
}

export const note = (text: string): HTMLElement => h("p", { class: "bk-note" }, text);
