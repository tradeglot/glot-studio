// Trader bar at the start of the chart's own toolbar: the current symbol, a type-to-search symbol
// box and timeframe buttons, shown in the Trader role in place of the chart's data menus. The top
// bar gets one wide button for the search and command dialog.
// Ctrl/Cmd+K opens the same search as a centered dialog from anywhere, in every role. The last
// symbol and timeframe are remembered in localStorage and shown again on the next visit.
import type { Timeframe } from "@glot-studio/data-feed";
import { t } from "../i18n";
import { LIVE_PREFIX, directMarkets, isBrokerFx, referenceMarkets, sourceName } from "../run/live";
import { symbolFromFile } from "@glot-studio/run";
import { isSampleData } from "../workspace/sample-data";
import type { Workspace } from "../workspace/workspace";
import { h } from "./dom";
import {
  BAR_TIMEFRAMES,
  fileEntry,
  isSearchShortcut,
  linkedPick,
  loadPick,
  marketEntry,
  savePick,
  type SymbolEntry,
} from "./symbol-list";
import type { SymbolActionId } from "./symbol-actions";
import { micButton } from "./assistant/mic";
import { SymbolSearch, type CommandBox, type SymbolActions } from "./symbol-search";

/** What the bar needs from the chart panel (`ChartPanel`). */
export interface TraderChart {
  readonly pick: { data: string; timeframe: Timeframe };
  selectData(path: string, tf?: Timeframe): void;
  onPick: () => void;
  readonly marketsReady: Promise<void>;
}

/** What the dialog's actions do (`main.ts` wires them once the views exist). None trades. */
export interface TraderActions {
  /** Adds a live market to the watchlist. */
  watch: (value: string) => void;
  /** Opens the alerts view (the symbol is already on the chart). */
  alert: () => void;
  /** Selects the horizontal line drawing tool (the symbol is already on the chart). */
  hline: () => void;
}

/** Every symbol the chart can show now: live markets first, then the project's price files. */
export function symbolEntries(ws: Workspace): SymbolEntry[] {
  const live = [...referenceMarkets, ...directMarkets()].map((m) =>
    marketEntry(
      m,
      LIVE_PREFIX,
      m.source === "tradeglot"
        ? t(isBrokerFx(m) ? "symbol.source.broker" : "symbol.source.reference")
        : sourceName(m.source),
    ),
  );
  const files = [...ws.files.keys()]
    .filter((f) => f.endsWith(".csv"))
    .map((f) =>
      isSampleData(f)
        ? fileEntry(f, t("sample.label"), t("symbol.source.file"))
        : fileEntry(f, symbolFromFile(f), t("symbol.source.file")),
    );
  return [...live, ...files];
}

const shortcutLabel = (): string =>
  /Mac|iPhone|iPad/.test(navigator.platform) ? "\u2318K" : "Ctrl K";

export function mountTraderBar(
  hosts: { toolbar: HTMLElement; header: HTMLElement },
  chart: TraderChart,
  ws: Workspace,
): { setActions: (a: TraderActions) => void; setCommand: (c: CommandBox) => void } {
  const entries = () => symbolEntries(ws);
  const pick = (e: SymbolEntry) =>
    chart.selectData(e.value, e.kind === "live" ? chart.pick.timeframe : undefined);
  let handlers: TraderActions | null = null;
  let commands: CommandBox | null = null;
  const command: CommandBox = {
    read: (q) => commands?.read(q) ?? null,
    draft: (q) => commands?.draft(q),
  };
  const actions: SymbolActions = {
    current: () => chart.pick.data,
    enabled: (id, target) => handlers !== null && (id !== "watch" || target.kind === "live"),
    run: (id: SymbolActionId, target) => {
      if (!handlers) return;
      if (id === "watch") return handlers.watch(target.value);
      if (target.value !== chart.pick.data) pick(target);
      if (id === "alert") handlers.alert();
      else handlers.hline();
    },
  };
  const code = h("strong", { class: "trader-symbol-code" });
  const source = h("span", { class: "trader-symbol-source muted" });
  const current = h(
    "div",
    { class: "trader-symbol", role: "status", "aria-label": t("symbol.current") },
    code,
    source,
  );
  const inline = new SymbolSearch({
    entries,
    onPick: pick,
    className: "symbol-inline",
    command,
  });
  const tfButtons = BAR_TIMEFRAMES.map(({ tf, label }) =>
    h(
      "button",
      {
        type: "button",
        class: "trader-tf",
        "data-tf": tf,
        "aria-label": t("symbol.tfLabel", { tf: label }),
        onclick: () => chart.selectData(chart.pick.data, tf),
      },
      label,
    ),
  );
  const tfGroup = h(
    "div",
    { class: "trader-tfs", role: "group", "aria-label": t("symbol.timeframe") },
    ...tfButtons,
  );
  const dialog = searchDialog(entries, pick, actions, command);
  const opener = h(
    "button",
    {
      type: "button",
      class: "trader-kbd",
      title: t("symbol.dialog"),
      "aria-label": t("symbol.dialog"),
      onclick: () => dialog.open(),
    },
    h("span", { class: "trader-kbd-text" }, t("symbol.command")),
    h("kbd", {}, shortcutLabel()),
  );
  hosts.header.append(opener);
  hosts.toolbar.prepend(
    h(
      "div",
      { class: "trader-bar", role: "search", "aria-label": t("symbol.bar") },
      current,
      inline.el,
      tfGroup,
    ),
  );

  const show = () => {
    const { data, timeframe } = chart.pick;
    const entry = entries().find((e) => e.value === data);
    code.textContent = entry?.symbol ?? t("symbol.noneChosen");
    source.textContent = entry ? entry.source : "";
    current.title = entry?.name ?? "";
    const live = entry?.kind === "live";
    for (const b of tfButtons) {
      const on = live && b.dataset.tf === timeframe;
      b.disabled = !live;
      b.title = live ? "" : t("symbol.tfFile");
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    }
  };
  chart.onPick = () => {
    savePick(chart.pick.data, chart.pick.timeframe);
    show();
  };
  ws.onChange(show);
  show();
  void chart.marketsReady.then(() => {
    const find = (p: { data: string | null } | null) =>
      entries().find((e) => e.value === p?.data && p.data !== null);
    const linked = linkedPick(location.search, LIVE_PREFIX);
    if (linked) dropLink();
    const wanted = find(linked) ? linked! : loadPick();
    const known = find(wanted);
    if (known) chart.selectData(known.value, wanted.timeframe ?? undefined);
    else show();
  });

  // Outside the code editor only: there Ctrl/Cmd+K starts the editor's own chords
  // (Ctrl+K Ctrl+C comments a line), which must keep working.
  window.addEventListener(
    "keydown",
    (e) => {
      if (!isSearchShortcut(e)) return;
      if (e.target instanceof Element && e.target.closest(".monaco-editor")) return;
      e.preventDefault();
      e.stopPropagation();
      dialog.open();
    },
    true,
  );
  return { setActions: (a) => (handlers = a), setCommand: (c) => (commands = c) };
}

/** Takes the linked market off the address, so a reload keeps what the person chose since. */
function dropLink(): void {
  const url = new URL(location.href);
  url.searchParams.delete("market");
  url.searchParams.delete("tf");
  history.replaceState(history.state, "", url);
}

/** The centered Ctrl/Cmd+K dialog around a second search box. */
function searchDialog(
  entries: () => readonly SymbolEntry[],
  onPick: (e: SymbolEntry) => void,
  actions: SymbolActions,
  command: CommandBox,
): { open: () => void } {
  const el = h("dialog", {
    class: "dialog symbol-dialog",
    "aria-labelledby": "symbol-dialog-title",
  });
  const search = new SymbolSearch({
    entries,
    alwaysOpen: true,
    actions: {
      ...actions,
      run: (id, target) => {
        el.close();
        actions.run(id, target);
      },
    },
    className: "symbol-palette",
    command: {
      read: command.read,
      draft: (q) => {
        el.close();
        command.draft(q);
      },
    },
    placeholder: t("symbol.placeholderCommand"),
    onPick: (e) => {
      el.close();
      onPick(e);
    },
    onEscape: () => el.close(),
  });
  search.input.after(micButton(search.input));
  el.append(
    h("h2", { id: "symbol-dialog-title" }, t("symbol.dialog")),
    search.el,
    h("p", { class: "symbol-hint muted" }, t("symbol.hint"), " ", t("symbol.hintActions")),
    h("p", { class: "symbol-hint symbol-command-hint muted" }, t("symbol.hintCommand")),
  );
  el.addEventListener("click", (e) => e.target === el && el.close());
  document.body.append(el);
  return {
    open: () => {
      if (!el.open) {
        // Another dialog is open: the shortcut does not stack a second one on top.
        if (document.querySelector("dialog[open]")) return;
        el.showModal();
      }
      search.reset();
      search.input.focus();
    },
  };
}
