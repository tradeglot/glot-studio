// Type-to-search symbol box (ARIA 1.2 combobox with a listbox popup). Used twice: inline in the
// trader bar and inside the Ctrl/Cmd+K dialog (`trader-bar.ts`). Arrow keys, Home, End and Page
// keys move the highlighted row, Enter picks it, Esc closes the list (and then the dialog).
// With `actions` (the dialog), an action word in the query adds an Actions section under the
// symbols (`symbol-actions.ts`); the keys move across both sections, shown as labeled groups.
import { t } from "../i18n";
import { clear, h } from "./dom";
import { parseActionQuery, type SymbolActionId } from "./symbol-actions";
import { filterSymbols, moveActive, type SymbolEntry } from "./symbol-list";

let nextId = 0;

export interface SymbolSearchOptions {
  entries: () => readonly SymbolEntry[];
  onPick: (e: SymbolEntry) => void;
  /** Esc with the list already closed (the dialog closes itself). */
  onEscape?: () => void;
  /** Keep the list open while the box is empty (the dialog shows everything at once). */
  alwaysOpen?: boolean;
  className: string;
  /** Accessible name of the box (default "Search symbols"). */
  label?: string;
  /** Actions on the highlighted symbol, offered when the query holds an action word. */
  actions?: SymbolActions;
  /** Typed trade commands (C04): "buy 0.01 gold stop 4080" offers Draft ticket first. */
  command?: CommandBox;
  placeholder?: string;
}

/** What the box reads a query as, and what Draft ticket does. Drafting never sends. */
export interface CommandBox {
  /** The order the query reads as (label like "Buy 0.01 XAUUSD" and its symbol), or null. */
  read: (query: string) => { label: string; symbol: string | null } | null;
  draft: (query: string) => void;
}

export interface SymbolActions {
  run: (id: SymbolActionId, target: SymbolEntry) => void;
  /** Whether the action can run on this symbol (default: yes). */
  enabled?: (id: SymbolActionId, target: SymbolEntry) => boolean;
  /** Value of the symbol on the chart now: the target while no symbol was typed. */
  current?: () => string;
}

type CommandId = "draft" | "alert";
type Row =
  | { kind: "symbol"; entry: SymbolEntry }
  | { kind: "command"; id: CommandId }
  | { kind: "action"; id: SymbolActionId };

export class SymbolSearch {
  readonly el: HTMLElement;
  readonly input: HTMLInputElement;
  private readonly list: HTMLUListElement;
  private shown: SymbolEntry[] = [];
  private actions: SymbolActionId[] = [];
  private commands: CommandId[] = [];
  private order: { label: string; symbol: string | null } | null = null;
  private rows: Row[] = [];
  private active = -1;
  /** The symbol the actions apply to: the last highlighted symbol row. */
  private target = -1;
  private readonly id = `symbol-search-${++nextId}`;

  constructor(private readonly opts: SymbolSearchOptions) {
    this.list = h("ul", {
      class: "symbol-results",
      id: `${this.id}-list`,
      role: "listbox",
      "aria-label": t("symbol.results"),
      hidden: true,
    });
    this.input = h("input", {
      class: "symbol-input",
      type: "search",
      role: "combobox",
      autocomplete: "off",
      spellcheck: "false",
      placeholder: opts.placeholder ?? t("symbol.placeholder"),
      "aria-label": opts.label ?? t("symbol.search"),
      "aria-autocomplete": "list",
      "aria-expanded": "false",
      "aria-controls": this.list.id,
    });
    this.input.addEventListener("input", () => this.open());
    this.input.addEventListener("focus", () => opts.alwaysOpen && this.open());
    this.input.addEventListener("keydown", (e) => this.key(e));
    this.input.addEventListener("blur", () => {
      // Let a click on a row land before the list goes away; a box back in focus keeps its list.
      if (!opts.alwaysOpen)
        setTimeout(() => document.activeElement !== this.input && this.close(), 150);
    });
    this.el = h("div", { class: `symbol-search ${opts.className}` }, this.input, this.list);
  }

  /** Clears the box and shows the full list (the dialog on opening). */
  reset(): void {
    this.input.value = "";
    this.open();
  }

  open(): void {
    const order = this.opts.command?.read(this.input.value) ?? null;
    this.order = order;
    if (order) this.openOrder(order);
    else {
      const parsed = this.opts.actions
        ? parseActionQuery(this.input.value)
        : { symbolQuery: this.input.value, actions: [] };
      this.shown = filterSymbols(this.opts.entries(), parsed.symbolQuery);
      this.actions = this.shown.length ? parsed.actions : [];
      this.commands = [];
      const onChart = parsed.symbolQuery.trim()
        ? -1
        : this.shown.findIndex((e) => e.value === this.opts.actions?.current?.());
      this.target = this.actions.length ? Math.max(onChart, 0) : 0;
    }
    this.rows = [
      ...this.shown.map((entry): Row => ({ kind: "symbol", entry })),
      ...this.commands.map((id): Row => ({ kind: "command", id })),
      ...this.actions.map((id): Row => ({ kind: "action", id })),
    ];
    const typed = this.input.value.trim() !== "";
    this.active = order ? this.shown.length : this.shown.length && typed ? this.target : -1;
    this.render();
  }

  /** The query reads as an order: its symbol's rows, then Draft ticket (Enter) and alert (Tab). */
  private openOrder(order: { symbol: string | null }): void {
    this.shown = order.symbol ? filterSymbols(this.opts.entries(), order.symbol, 5) : [];
    this.actions = [];
    this.commands = this.shown.length && this.opts.actions ? ["draft", "alert"] : ["draft"];
    this.target = 0;
  }

  close(): void {
    this.list.hidden = true;
    this.input.setAttribute("aria-expanded", "false");
    this.input.removeAttribute("aria-activedescendant");
    this.active = -1;
  }

  private render(): void {
    clear(this.list);
    const options = this.shown.map((e, i) =>
      h(
        "li",
        {
          id: `${this.id}-opt-${i}`,
          role: "option",
          class: "symbol-option",
          "data-value": e.value,
          "aria-selected": "false",
          onmousedown: (ev: Event) => ev.preventDefault(),
          onclick: () => this.pick(e),
        },
        h("span", { class: "symbol-code" }, e.symbol),
        h("span", { class: "symbol-name" }, e.kind === "file" ? "" : e.name),
        h("span", { class: "symbol-source" }, e.source),
      ),
    );
    const commands = this.commands.map((id, i) =>
      h(
        "li",
        {
          id: `${this.id}-cmd-${i}`,
          role: "option",
          class: "symbol-option symbol-action symbol-command",
          "data-command": id,
          "aria-selected": "false",
          onmousedown: (ev: Event) => ev.preventDefault(),
          onclick: () => this.runCommand(id),
        },
        h("span", {}, this.commandText(id)),
        h("kbd", { class: "symbol-key muted" }, id === "draft" ? "Enter" : "Tab"),
      ),
    );
    if (!this.actions.length && !commands.length) this.list.append(...options);
    else {
      const actions = this.actions.map((id, i) =>
        h("li", {
          id: `${this.id}-act-${i}`,
          role: "option",
          class: "symbol-option symbol-action",
          "data-action": id,
          "aria-selected": "false",
          onmousedown: (ev: Event) => ev.preventDefault(),
          onclick: () => this.runAction(id),
        }),
      );
      if (options.length)
        this.list.append(this.group("symbols", t("symbol.group.symbols"), options));
      this.list.append(this.group("actions", t("symbol.group.actions"), [...commands, ...actions]));
    }
    if (!this.shown.length && !commands.length)
      this.list.append(h("li", { class: "symbol-empty", role: "presentation" }, t("symbol.none")));
    this.list.hidden = false;
    this.input.setAttribute("aria-expanded", "true");
    this.highlight();
  }

  /** A labeled group of options inside the listbox. */
  private group(name: string, label: string, options: HTMLElement[]): HTMLElement {
    const id = `${this.id}-${name}`;
    return h(
      "li",
      { role: "group", class: `symbol-group symbol-group-${name}`, "aria-labelledby": id },
      h("div", { id, class: "symbol-group-label", role: "presentation" }, label),
      h("ul", { role: "none", class: "symbol-group-rows" }, ...options),
    );
  }

  /** Action rows name the symbol they apply to, so their text follows the highlight. */
  private labelActions(): void {
    const target = this.shown[this.target];
    if (!target) return;
    this.list.querySelectorAll<HTMLElement>("[data-action]").forEach((row) => {
      const id = row.dataset.action as SymbolActionId;
      const off = this.opts.actions?.enabled?.(id, target) === false;
      row.textContent = t(`symbol.action.${id}`, { symbol: target.symbol });
      row.setAttribute("aria-disabled", String(off));
      row.title = off && id === "watch" ? t("symbol.action.watchFile") : "";
    });
  }

  private highlight(): void {
    if (this.rows[this.active]?.kind === "symbol") this.target = this.active;
    this.labelActions();
    const rows = this.list.querySelectorAll<HTMLElement>("[role=option]");
    rows.forEach((r, i) => r.setAttribute("aria-selected", String(i === this.active)));
    const row = rows[this.active];
    if (row) {
      this.input.setAttribute("aria-activedescendant", row.id);
      row.scrollIntoView?.({ block: "nearest" });
    } else this.input.removeAttribute("aria-activedescendant");
  }

  private key(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (!this.opts.alwaysOpen && !this.list.hidden) this.close();
      else this.opts.onEscape?.();
      return;
    }
    if (e.key === "Tab" && this.commands.includes("alert") && !e.shiftKey) {
      e.preventDefault();
      this.runCommand("alert");
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const row = this.rows[this.active];
      if (row?.kind === "action") this.runAction(row.id);
      else if (row?.kind === "command") this.runCommand(row.id);
      else {
        const hit = row?.entry ?? (this.input.value.trim() ? this.shown[0] : undefined);
        if (hit) this.pick(hit);
      }
      return;
    }
    if (this.list.hidden && (e.key === "ArrowDown" || e.key === "ArrowUp")) this.open();
    // Home and End stay with the text box while it has text.
    if ((e.key === "Home" || e.key === "End") && this.input.value) return;
    const next = moveActive(this.active, e.key, this.rows.length);
    if (next === undefined) return;
    e.preventDefault();
    this.active = next;
    this.highlight();
  }

  private commandText(id: CommandId): string {
    if (id === "draft") return t("symbol.cmd.draft", { order: this.order?.label ?? "" });
    return t("symbol.action.alert", { symbol: this.shown[0]?.symbol ?? "" });
  }

  private runCommand(id: CommandId): void {
    if (id === "alert") return this.runAction("alert");
    const query = this.input.value;
    this.input.value = "";
    this.close();
    this.opts.command?.draft(query);
  }

  private runAction(id: SymbolActionId): void {
    const target = this.shown[this.target];
    const actions = this.opts.actions;
    if (!target || !actions || actions.enabled?.(id, target) === false) return;
    this.input.value = "";
    this.close();
    actions.run(id, target);
  }

  private pick(e: SymbolEntry): void {
    this.input.value = "";
    this.close();
    this.opts.onPick(e);
  }
}
