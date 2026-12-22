// Quick code view beside the chart: the {} button of an indicator row slides in its source,
// read-only and highlighted, with "Open in editor" to edit it. Closes on Esc or the close button.
import { t } from "../i18n";
import type { Workspace } from "../workspace/workspace";
import { h } from "./dom";

export class CodePeek {
  readonly el = h("aside", { class: "code-peek", hidden: true, "aria-label": t("studies.code") });
  private title = h("strong", { class: "code-peek-title" });
  private body = h("pre", { class: "code-peek-body", tabindex: 0 });
  private path: string | null = null;

  constructor(private readonly ws: Workspace) {
    const open = h("button", { type: "button", class: "btn" }, t("studies.openInEditor"));
    open.addEventListener("click", () => {
      if (this.path) this.ws.open(this.path);
      this.close();
    });
    const close = h("button", {
      type: "button",
      class: "study-btn code-peek-close",
      "aria-label": t("studies.close"),
      title: t("studies.close"),
    });
    close.textContent = "×";
    close.addEventListener("click", () => this.close());
    this.el.append(h("header", { class: "code-peek-head" }, this.title, open, close), this.body);
    this.el.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.close();
    });
    ws.onEdit((p) => {
      if (p === this.path) void this.fill();
    });
  }

  /** Shows `path`, or closes when it is already shown. */
  toggle(path: string): void {
    if (!this.el.hidden && this.path === path) return this.close();
    this.path = path;
    this.title.textContent = path;
    this.el.hidden = false;
    void this.fill();
    this.body.focus();
  }

  close(): void {
    this.el.hidden = true;
    this.path = null;
  }

  get shown(): string | null {
    return this.el.hidden ? null : this.path;
  }

  private async fill(): Promise<void> {
    const path = this.path;
    const text = path ? (this.ws.files.get(path) ?? "") : "";
    this.body.textContent = text;
    if (!path?.endsWith(".glot")) return;
    try {
      const { monaco } = await import("../editor/monaco");
      const html = await monaco.editor.colorize(text, "glot", { tabSize: 4 });
      if (this.path === path) this.body.innerHTML = html;
    } catch {
      // plain text stays
    }
  }
}
