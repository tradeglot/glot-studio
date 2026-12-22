// The "/" box on the chart (ARIA combobox with a listbox): press "/" outside a text field, or the
// rail button, type a symbol, a timeframe, a price, a date or a command, and press Enter. Arrow
// keys move, Esc closes and gives the focus back. `run/chart-commands.ts` reads the text.
import { t } from "../i18n";
import type { ChartCommand } from "../run/chart-commands";
import { clear, h } from "./dom";
import { moveActive } from "./symbol-list";

export interface CommandBoxOptions {
  read: (query: string) => ChartCommand[];
  /** Runs a command; a returned message stays in the box (the command could not run). */
  run: (c: ChartCommand) => string | null;
  label: (c: ChartCommand) => string;
}

export class ChartCommandBox {
  readonly el: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly list = h("ul", {
    class: "symbol-results",
    id: "chart-command-list",
    role: "listbox",
    "aria-label": t("chartTools.results"),
  });
  private readonly note = h("p", { class: "chart-command-note", role: "status" });
  private commands: ChartCommand[] = [];
  private active = 0;
  private back: HTMLElement | null = null;

  constructor(private readonly opts: CommandBoxOptions) {
    this.input = h("input", {
      class: "symbol-input",
      type: "text",
      role: "combobox",
      autocomplete: "off",
      spellcheck: "false",
      placeholder: t("chartTools.placeholder"),
      "aria-label": t("chartTools.command"),
      "aria-autocomplete": "list",
      "aria-expanded": "true",
      "aria-controls": this.list.id,
    });
    this.input.addEventListener("input", () => this.show());
    this.input.addEventListener("keydown", (e) => this.key(e));
    this.el = h(
      "div",
      { class: "chart-command", hidden: true },
      this.list,
      this.note,
      h(
        "div",
        { class: "chart-command-row" },
        h("kbd", { "aria-hidden": "true" }, "/"),
        this.input,
      ),
    );
    this.el.addEventListener("focusout", (e) => {
      if (!this.el.contains(e.relatedTarget as Node | null)) this.close(false);
    });
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  open(): void {
    if (this.isOpen) return this.input.focus();
    this.back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.input.value = "";
    this.el.hidden = false;
    this.show();
    this.input.focus();
  }

  close(refocus = true): void {
    if (!this.isOpen) return;
    this.el.hidden = true;
    if (refocus) this.back?.focus();
    this.back = null;
  }

  private show(): void {
    this.commands = this.opts.read(this.input.value);
    this.active = 0;
    this.note.textContent = this.commands.length ? "" : t("chartTools.none");
    clear(this.list);
    this.list.hidden = !this.commands.length;
    this.commands.forEach((c, i) =>
      this.list.append(
        h(
          "li",
          {
            id: `chart-command-${i}`,
            role: "option",
            class: "symbol-option symbol-action",
            "data-command": c.id,
            onmousedown: (e: Event) => e.preventDefault(),
            onclick: () => this.run(c),
          },
          this.opts.label(c),
        ),
      ),
    );
    this.highlight();
  }

  private highlight(): void {
    [...this.list.children].forEach((r, i) =>
      r.setAttribute("aria-selected", String(i === this.active)),
    );
    const row = this.list.children[this.active];
    if (row) {
      this.input.setAttribute("aria-activedescendant", row.id);
      row.scrollIntoView({ block: "nearest" });
    } else this.input.removeAttribute("aria-activedescendant");
  }

  private run(c: ChartCommand): void {
    const problem = this.opts.run(c);
    if (problem) this.note.textContent = problem;
    else this.close(this.el.contains(document.activeElement));
  }

  private key(e: KeyboardEvent): void {
    if (e.isComposing) return;
    if (e.key === "Escape") this.close();
    else if (e.key === "Enter") {
      const c = this.commands[this.active];
      if (c) this.run(c);
    } else {
      if ((e.key === "Home" || e.key === "End") && this.input.value) return;
      const next = moveActive(this.active, e.key, this.commands.length);
      if (next === undefined) return;
      this.active = next;
      this.highlight();
    }
    e.preventDefault();
    e.stopPropagation();
  }
}
