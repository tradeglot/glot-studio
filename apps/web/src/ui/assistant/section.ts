// Assistant section of the Trader rail (DT02, DT10): Chat, Inbox, Price alerts and Dictionary
// tabs on the left; a right column with the morning report (C12), the compact inbox card (C13)
// and the "Just learned" card. `#trade/assistant/<tab>` opens a tab (the bell uses `inbox`).
import { t } from "../../i18n";
import type { Lexicon } from "../../trader/lexicon";
import { clear, h } from "../dom";
import { ChatView, type ChatDeps } from "./chat";
import { DictionaryView, layerText, meaningText } from "./dictionary";

export type AssistantTab = "chat" | "inbox" | "alerts" | "dictionary";
type Tab = AssistantTab;
const TABS: readonly Tab[] = ["chat", "inbox", "alerts", "dictionary"];
const TAB_LABEL = {
  chat: "assistant.chat",
  inbox: "assistant.tab.inbox",
  alerts: "assistant.tab.alerts",
  dictionary: "assistant.dict.tab",
} as const;

/** The tab named by `#trade/assistant/<tab>`, or null. */
export function tabFromHash(hash: string): Tab | null {
  const m = /^#trade\/assistant\/([a-z]+)$/.exec(hash);
  return m && (TABS as readonly string[]).includes(m[1]!) ? (m[1] as Tab) : null;
}

/** Views made by the inbox wiring (`trader/inbox-wire.ts`), placed by this section. */
export interface AssistantExtras {
  inbox: HTMLElement;
  inboxCard: HTMLElement;
  alerts: HTMLElement;
  /** Built when the section first opens (it starts a few price feeds). */
  report: () => HTMLElement;
}

export interface AssistantSection {
  chat: ChatView;
  show(tab: Tab): void;
}

function learnedCard(lexicon: Lexicon, show: (tab: Tab) => void): HTMLElement {
  const list = h("ul", { class: "learned-list" });
  const paint = () => {
    const own = lexicon.mine.slice(0, 3);
    const fill = lexicon.all().filter((w) => w.layer === "vi" && w.kind === "action");
    clear(list);
    for (const w of [...own, ...fill].slice(0, 3))
      list.append(
        h(
          "li",
          { class: "learned-row", "data-layer": w.layer },
          h("span", {}, `"${w.word}"`),
          h("span", { class: "muted" }, `${meaningText(w)} · ${layerText(w)}`),
        ),
      );
  };
  lexicon.subscribe(paint);
  paint();
  return h(
    "section",
    { class: "assistant-card learned-card", "aria-labelledby": "assistant-learned-title" },
    h(
      "div",
      { class: "assistant-card-head" },
      h(
        "h3",
        { class: "assistant-card-title", id: "assistant-learned-title" },
        t("assistant.learned"),
      ),
      h(
        "button",
        { type: "button", class: "btn btn-small", onclick: () => show("dictionary") },
        t("assistant.dict.tab"),
      ),
    ),
    list,
  );
}

/** Builds the section inside `host`; returns the chat (the command box can type into it). */
export function mountAssistant(
  host: HTMLElement,
  deps: ChatDeps & { lexicon: Lexicon },
  extras: AssistantExtras,
): AssistantSection {
  const chat = new ChatView(deps);
  const dictionary = new DictionaryView(deps.lexicon);
  const tabs = TABS.map((id) =>
    h(
      "button",
      {
        type: "button",
        role: "tab",
        id: `assistant-tab-${id}`,
        class: "assistant-tab",
        "data-tab": id,
        "aria-controls": `assistant-pane-${id}`,
        onclick: () => show(id),
      },
      t(TAB_LABEL[id]),
    ),
  );
  const pane = (id: Tab, body: HTMLElement) =>
    h(
      "div",
      {
        role: "tabpanel",
        id: `assistant-pane-${id}`,
        class: "assistant-pane",
        "aria-labelledby": `assistant-tab-${id}`,
      },
      body,
    );
  const bodies: Record<Tab, HTMLElement> = {
    chat: chat.el,
    inbox: extras.inbox,
    alerts: extras.alerts,
    dictionary: dictionary.el,
  };
  const panes = TABS.map((id) => pane(id, bodies[id]));
  function show(id: Tab): void {
    tabs.forEach((b, i) => {
      const on = b.dataset.tab === id;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      panes[i]!.hidden = !on;
    });
    // Keep the address in step without a new history entry, so the bell can open the tab again.
    if (location.hash.startsWith("#trade/assistant")) {
      const want = id === "chat" ? "#trade/assistant" : `#trade/assistant/${id}`;
      if (location.hash !== want) history.replaceState(history.state, "", want);
    }
  }
  const tablist = h(
    "div",
    { class: "assistant-tabs", role: "tablist", "aria-label": t("trader.section.assistant") },
    ...tabs,
  );
  tablist.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = tabs.findIndex((b) => b.getAttribute("aria-selected") === "true");
    const step = e.key === "ArrowRight" ? 1 : tabs.length - 1;
    const next = tabs[(i + step) % tabs.length]!;
    show(next.dataset.tab as Tab);
    next.focus();
  });
  host.classList.add("assistant-section");
  host.append(
    h("div", { class: "assistant-main assistant-card" }, tablist, ...panes),
    h(
      "div",
      { class: "assistant-side" },
      extras.report(),
      extras.inboxCard,
      learnedCard(deps.lexicon, show),
    ),
  );
  show(tabFromHash(location.hash) ?? "chat");
  window.addEventListener("hashchange", () => {
    const tab = tabFromHash(location.hash);
    if (tab) show(tab);
  });
  return { chat, show };
}
