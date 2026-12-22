// Bottom panel with tabs. Each view registers a tab; later parts add Backtest and Debug.
import { clear, h } from "./dom";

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
  /** Called when a view is shown (the layout opens a collapsed panel). */
  onShow: (id: string) => void = () => undefined;

  constructor(
    private readonly tabs: HTMLElement,
    private readonly body: HTMLElement,
  ) {}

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
    this.render();
    this.onShow(id);
  }

  render(): void {
    clear(this.tabs);
    clear(this.body);
    for (const v of this.views) {
      const active = v.id === this.active;
      const badge = v.badge?.();
      this.tabs.append(
        h(
          "button",
          {
            class: active ? "panel-tab active" : "panel-tab",
            role: "tab",
            "aria-selected": String(active),
            "data-view": v.id,
            onclick: () => this.show(v.id),
          },
          v.title(),
          badge ? h("span", { class: "count" }, badge) : null,
        ),
      );
      if (active) this.body.append(v.body);
    }
  }
}
