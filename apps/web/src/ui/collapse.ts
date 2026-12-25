// Collapse and restore the explorer, the editor (with the bottom panel), the bottom panel and the
// chart, so one area can use the space when needed. The editor and the chart are never both hidden. Toggles sit in the activity bar (always visible) and in each area's own
// bar; the choice is remembered in this browser, separately for each role (`roles.ts`).
import { t } from "../i18n";
import type { Layout } from "./layout";
import { icon } from "./layout";
import type { Panel } from "./panel";
import { h } from "./dom";

export type Region = "explorer" | "editor" | "panel" | "chart";

/** The Developer layout keeps the key used before roles existed, so saved layouts carry over. */
const KEY = "glot.layout.collapsed";
const keyFor = (role: string) => (role === "developer" ? KEY : `${KEY}.${role}`);
const CLASS: Record<Region, string> = {
  explorer: "no-explorer",
  editor: "no-editor",
  panel: "no-panel",
  chart: "no-chart",
};
/** 24 px outline icons: a folder, code brackets, a bottom panel, a candle chart. */
const ICONS: Record<Region, string> = {
  explorer: "M4 6h6l2 2h8v10H4z",
  editor: "M9 7l-5 5 5 5M15 7l5 5-5 5",
  panel: "M4 5h16v14H4zM4 14h16",
  chart: "M7 4v16M17 4v16M5 8h4v8H5zM15 6h4v6h-4z",
};

/** Four corners: widen the chart over the editor. */
const EXPAND = "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5";

export class Collapse {
  private closed = new Set<Region>();
  private buttons: { region: Region; el: HTMLButtonElement }[] = [];
  private key = KEY;
  private uncover: () => boolean = () => false;

  constructor(
    private readonly layout: Layout,
    private readonly panel: Panel,
  ) {
    this.load(KEY, []);
    for (const r of ["explorer", "editor", "panel", "chart"] as Region[]) {
      layout.activity.append(this.button(r, "activity-item"));
    }
    layout.editorBar.append(this.button("editor", "area-toggle", true));
    layout.panelBar.append(this.button("panel", "area-toggle", true));
    const toolbar = layout.chart.querySelector(".chart-toolbar");
    // Widen the chart over the editor, or hide the chart.
    toolbar?.append(
      this.button("editor", "area-toggle expand", false, EXPAND),
      this.button("chart", "area-toggle", true),
    );
    // Picking a panel tab (or a view showing itself, like a finished backtest) opens the panel.
    panel.onShow = () => {
      this.uncover();
      this.set("panel", true);
    };
    this.apply();
  }

  /** Switch to a role's own saved layout, or its default when it has none yet. */
  useRole(role: string, defaults: readonly Region[]): void {
    this.load(keyFor(role), defaults);
    this.apply();
  }

  private load(key: string, defaults: readonly Region[]): void {
    this.key = key;
    this.closed.clear();
    let saved: Region[] = [...defaults];
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) saved = JSON.parse(raw) as Region[];
    } catch {
      // storage unavailable: use the defaults
    }
    for (const r of saved) if (r in CLASS) this.closed.add(r);
    if (this.closed.has("editor")) this.closed.delete("chart");
  }

  /** Shows a panel view, opening the editor area it sits in (the Trader role keeps it closed). */
  openView(id: string): void {
    this.set("editor", true);
    this.panel.show(id);
  }

  /** `fn` puts away what covers the editor area (the library) and says whether anything did. */
  onView(fn: () => boolean): void {
    this.uncover = fn;
  }

  isOpen(r: Region): boolean {
    return !this.closed.has(r);
  }

  toggle(r: Region): void {
    this.set(r, this.closed.has(r));
  }

  set(r: Region, open: boolean): void {
    if (open === this.isOpen(r)) return;
    if (open) this.closed.delete(r);
    else this.closed.add(r);
    // Hiding the editor or the chart brings the other one back.
    if (!open && r === "editor") this.closed.delete("chart");
    if (!open && r === "chart") this.closed.delete("editor");
    this.apply();
    try {
      localStorage.setItem(this.key, JSON.stringify([...this.closed]));
    } catch {
      // not remembered this time
    }
  }

  private button(region: Region, cls: string, small = false, path?: string): HTMLButtonElement {
    const el = h(
      "button",
      {
        type: "button",
        class: cls,
        "data-toggle": region,
        onclick: () => {
          // The rail's Code and Results first bring back what the library covers.
          const covers = region === "editor" || region === "panel";
          if (covers && this.uncover() && cls === "activity-item") this.set(region, true);
          else this.toggle(region);
        },
      },
      small ? h("span", { class: "chevron", "aria-hidden": "true" }) : icon(path ?? ICONS[region]),
      cls === "activity-item"
        ? h("span", { class: "rail-label" }, t(`layout.rail.${region}` as const))
        : null,
    ) as HTMLButtonElement;
    this.buttons.push({ region, el });
    return el;
  }

  private apply(): void {
    const { workbench, center } = this.layout;
    for (const r of Object.keys(CLASS) as Region[]) {
      (r === "panel" ? center : workbench).classList.toggle(CLASS[r], this.closed.has(r));
    }
    for (const { region, el } of this.buttons) {
      const open = this.isOpen(region);
      const label = t(`layout.${open ? "hide" : "show"}.${region}` as const);
      el.title = label;
      el.setAttribute("aria-label", label);
      el.setAttribute("aria-pressed", String(open));
      el.classList.toggle("active", open && el.classList.contains("activity-item"));
    }
  }
}
