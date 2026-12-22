// Trader sections: the five places of
// the Trader rail. Market is the workbench itself (watchlist, chart, drawing tools); the other
// four mount their own view over the workbench. Until their slices land they show an honest empty
// state: what will be there, no dates.
import { t, type MessageKey } from "../i18n";
import { h } from "./dom";
import { icon } from "./layout";

export type SectionId = "market" | "assistant" | "auto" | "portfolio" | "account";

export interface TraderSection {
  id: SectionId;
  /** Rail label (`trader.section.*`). */
  label: MessageKey;
  /** 24 px outline icon path (brand skill §1.2). */
  icon: string;
  /**
   * Builds the section's view inside `host`, once, the first time the section is opened.
   * Absent for Market, which is the workbench.
   */
  mount?: (host: HTMLElement, go: (id: SectionId) => void) => void;
}

/** An empty section: title, one sentence of what will be there, a way back to Market. */
function emptyState(id: SectionId, text: MessageKey, path: string): TraderSection["mount"] {
  return (host, go) => {
    const title = `trader.section.${id}` as MessageKey;
    host.append(
      h(
        "div",
        { class: "trader-empty", "data-empty": id },
        h("span", { class: "trader-empty-icon" }, icon(path)),
        h("h2", { class: "trader-empty-title" }, t(title)),
        h("p", { class: "trader-empty-text" }, t(text)),
        h("p", { class: "trader-empty-note muted" }, t("trader.empty.note")),
        h(
          "button",
          { type: "button", class: "btn btn-ghost", onclick: () => go("market") },
          t("trader.empty.back"),
        ),
      ),
    );
  };
}

/** Views provided once their slice is wired (`trader/mount.ts`); the empty state until then. */
const provided = new Map<SectionId, NonNullable<TraderSection["mount"]>>();

/** Sections that showed their empty state before their view was provided (opened at start). */
const waiting = new Map<SectionId, [HTMLElement, (id: SectionId) => void]>();

/** Replaces a section's empty state with its view, also when it is already shown. */
export function provideSection(id: SectionId, mount: NonNullable<TraderSection["mount"]>): void {
  provided.set(id, mount);
  const shown = waiting.get(id);
  if (!shown) return;
  waiting.delete(id);
  shown[0].replaceChildren();
  mount(...shown);
}

/** The provided view, else the empty state until one is provided. */
function viewOr(id: SectionId, empty: TraderSection["mount"]): TraderSection["mount"] {
  return (host, go) => {
    const view = provided.get(id);
    if (view) return view(host, go);
    waiting.set(id, [host, go]);
    empty!(host, go);
  };
}

const ICON = {
  // A candlestick pair.
  market: "M8 4v16M16 4v16M6 8h4v7H6zM14 6h4v9h-4z",
  // A speech bubble.
  assistant: "M5 5h14v10H10l-4 4v-4H5z",
  // A robot head.
  auto: "M6 9h12v9H6zM12 5v4M9 13h.01M15 13h.01M3 12v3M21 12v3",
  // A briefcase.
  portfolio: "M4 8h16v11H4zM9 8V5h6v3M4 13h16",
  // A person.
  account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5",
} as const;

export const SECTIONS: readonly TraderSection[] = [
  { id: "market", label: "trader.section.market", icon: ICON.market },
  {
    id: "assistant",
    label: "trader.section.assistant",
    icon: ICON.assistant,
    mount: viewOr("assistant", emptyState("assistant", "trader.empty.assistant", ICON.assistant)),
  },
  {
    id: "auto",
    label: "trader.section.auto",
    icon: ICON.auto,
    mount: viewOr("auto", emptyState("auto", "trader.empty.auto", ICON.auto)),
  },
  {
    id: "portfolio",
    label: "trader.section.portfolio",
    icon: ICON.portfolio,
    mount: viewOr("portfolio", emptyState("portfolio", "trader.empty.portfolio", ICON.portfolio)),
  },
  {
    id: "account",
    label: "trader.section.account",
    icon: ICON.account,
    mount: viewOr("account", emptyState("account", "trader.empty.account", ICON.account)),
  },
];

export const HASH_PREFIX = "#trade/";

/** The section named by a `#trade/<id>` or `#trade/<id>/<tab>` address, else null. */
export function sectionFromHash(hash: string): SectionId | null {
  if (!hash.startsWith(HASH_PREFIX)) return null;
  const id = hash.slice(HASH_PREFIX.length).split("/")[0];
  return SECTIONS.find((s) => s.id === id)?.id ?? null;
}

export function isSection(v: unknown): v is SectionId {
  return SECTIONS.some((s) => s.id === v);
}
