// Bottom panel with tabs. Each view registers a tab. On computers the everyday tabs stay in the
// row and the others are under "More"; the one in use always shows. Phones scroll one row.
import { t } from "../i18n";
import { clear, h } from "./dom";
import { isPhone, PHONE_QUERY } from "./phone";

/** Everyday tabs, in the order they are added. */
const EVERYDAY = new Set(["problems", "backtest", "output", "debug"]);

export interface PanelView {
  id: string;
  title: () => string;
  body: HTMLElement;
  /** Optional count shown next to the title (for example the number of problems). */
  badge?: () => string;
}

export class Panel {
  private views: PanelView[] = [];
  private active: string | null = null;
  private readonly more = h("div", { class: "panel-more-list", hidden: true });
  private readonly moreButton = h(
    "button",
    {
      type: "button",
      class: "panel-more",
      "aria-expanded": "false",
      onclick: () => this.openMore(this.more.hidden),
    },
    t("panel.more"),
    h("span", { class: "chevron", "aria-hidden": "true" }),
  );
  /** Called when a view is shown (the layout opens a collapsed panel). */
  onShow: (id: string) => void = () => undefined;

  constructor(
    private readonly tabs: HTMLElement,
    private readonly body: HTMLElement,
    bar: HTMLElement,
  ) {
    const wrap = h("div", { class: "panel-more-wrap" }, this.moreButton, this.more);
    bar.append(wrap);
    wrap.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || this.more.hidden) return;
      this.openMore(false);
      this.moreButton.focus();
    });
    document.addEventListener("pointerdown", (e) => {
      if (e.target instanceof Node && !wrap.contains(e.target)) this.openMore(false);
    });
    window.matchMedia?.(PHONE_QUERY).addEventListener?.("change", () => this.render());
  }

  private openMore(open: boolean): void {
    this.more.hidden = !open;
    this.moreButton.setAttribute("aria-expanded", String(open));
  }

  add(view: PanelView): void {
    this.views.push(view);
    if (!this.active) this.active = view.id;
    this.render();
  }

  remove(id: string): void {
    this.views = this.views.filter((v) => v.id !== id);
    if (this.active === id) this.active = this.views[0]?.id ?? null;
    this.render();
  }

  has(id: string): boolean {
    return this.views.some((v) => v.id === id);
  }

  show(id: string): void {
    this.active = id;
    this.openMore(false);
    this.render();
    this.onShow(id);
  }

  render(): void {
    clear(this.tabs);
    clear(this.more);
    clear(this.body);
    const phone = isPhone();
    for (const v of this.views) {
      const active = v.id === this.active;
      const badge = v.badge?.();
      const inRow = phone || active || EVERYDAY.has(v.id);
      (inRow ? this.tabs : this.more).append(
        h(
          "button",
          {
            class: active ? "panel-tab active" : "panel-tab",
            type: "button",
            ...(inRow ? { role: "tab", "aria-selected": String(active) } : {}),
            "data-view": v.id,
            onclick: () => this.show(v.id),
          },
          v.title(),
          badge ? h("span", { class: "count" }, badge) : null,
        ),
      );
      if (active) this.body.append(v.body);
    }
    this.moreButton.hidden = !this.more.children.length;
  }
}
