// Drawing tools: a vertical rail at the chart's left edge with horizontal line, trend line,
// rectangle and measure, a magnet that snaps to open, high, low or close, "extend right" for the
// selected trend line, delete and remove all. Drawings are drawn by `@glot-studio/chart` in
// price and time space and kept per symbol and source (`run/drawings-store.ts`). Esc cancels,
// Delete removes the selected drawing. Phones do not show the rail (CSS).
import {
  formatNumber,
  signed,
  type Drawing,
  type DrawingKind,
  type GlotChart,
  type Measure,
} from "@glot-studio/chart";
import { t, type MessageKey } from "../i18n";
import { loadDrawings, saveDrawings } from "../run/drawings-store";
import type { Workspace } from "../workspace/workspace";
import { h } from "./dom";
import { icon } from "./layout";
import { isPhone } from "./phone";

const MAGNET_KEY = "glot-studio.drawings.magnet";

const TOOLS: { kind: DrawingKind; label: MessageKey; path: string }[] = [
  { kind: "hline", label: "draw.hline", path: "M3 12h18M7 9v6" },
  { kind: "trend", label: "draw.trend", path: "M5 19L19 5M3.5 20.5l3-3M17.5 6.5l3-3" },
  { kind: "rect", label: "draw.rect", path: "M5 6h14v12H5z" },
  { kind: "measure", label: "draw.measure", path: "M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" },
];

/** What the rail needs from the chart panel. */
export interface DrawingChart {
  readonly chart: GlotChart;
  readonly pick: { data: string };
  onPick: () => void;
  readonly marketsReady: Promise<void>;
}

/** Measure label in the UI language, numbers in the international format. */
export function measureText(m: Measure, fmt: (v: number) => string): string {
  const change = signed(m.change, fmt);
  const bars = formatNumber(m.bars, 0);
  return m.percent === null
    ? t("draw.measureTextNoPct", { change, bars })
    : t("draw.measureText", { change, bars, pct: signed(m.percent, (v) => formatNumber(v, 2)) });
}

const button = (label: string, path: string, extra: Record<string, string> = {}) => {
  const b = h("button", { type: "button", class: "draw-btn", "aria-label": label, title: label });
  for (const [k, v] of Object.entries(extra)) b.setAttribute(k, v);
  b.append(icon(path));
  return b;
};

export class DrawingRail {
  readonly el: HTMLElement;
  private source = "";
  private readonly tools: Map<DrawingKind, HTMLButtonElement>;
  private readonly magnet = button(t("draw.magnet"), "M6 4v8a6 6 0 0012 0V4M6 8h4M14 8h4", {
    "aria-pressed": "false",
    "data-action": "magnet",
  });
  private readonly extend = button(t("draw.extend"), "M4 18l9-7M16 8.6l1.5-1.2M19.5 6l1-.8", {
    "aria-pressed": "false",
    "data-action": "extend",
  });
  private readonly del = button(t("draw.delete"), "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13", {
    "data-action": "delete",
  });
  private readonly clearAll = button(
    t("draw.clear"),
    "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11l4 4M14 11l-4 4",
    { "data-action": "clear" },
  );
  private readonly note = h("span", { class: "visually-hidden", role: "status" });

  constructor(
    private readonly panel: DrawingChart,
    private readonly host: HTMLElement,
  ) {
    const tools = panel.chart.drawings;
    this.tools = new Map(
      TOOLS.map((d) => [d.kind, button(t(d.label), d.path, { "aria-pressed": "false" })]),
    );
    for (const [kind, b] of this.tools)
      b.addEventListener("click", () => tools.setTool(tools.tool === kind ? null : kind));
    this.magnet.addEventListener("click", () => this.setMagnet(!tools.magnet));
    this.extend.addEventListener("click", () => {
      const d = tools.selected;
      if (d?.kind === "trend") tools.setExtend(d.id, !d.extend);
    });
    this.del.addEventListener("click", () => this.remove());
    this.clearAll.addEventListener("click", () => this.confirmClear());
    this.el = h(
      "div",
      {
        class: "draw-rail",
        role: "toolbar",
        "aria-orientation": "vertical",
        "aria-label": t("draw.rail"),
        title: t("draw.hint"),
      },
      ...this.tools.values(),
      h("span", { class: "draw-sep", "aria-hidden": "true" }),
      this.magnet,
      this.extend,
      this.del,
      this.clearAll,
      this.note,
    );
    tools.measureText = measureText;
    tools.events = {
      onChange: (list) => {
        saveDrawings(this.source, list);
        this.render();
      },
      onTool: () => this.render(),
      onSelect: () => this.render(),
    };
    this.setMagnet(loadMagnet());
    document.addEventListener("keydown", (e) => this.key(e));
  }

  /** Selects a drawing tool, as its rail button does (the Ctrl/Cmd+K actions). */
  selectTool(kind: DrawingKind): void {
    this.panel.chart.drawings.setTool(kind);
  }

  /** Loads the drawings of the chart's symbol and source when it changed. */
  sync(): void {
    const next = this.panel.pick.data;
    if (next === this.source) return;
    this.source = next;
    this.panel.chart.drawings.set(loadDrawings(next));
    this.render();
  }

  private render(): void {
    const tools = this.panel.chart.drawings;
    for (const [kind, b] of this.tools) b.setAttribute("aria-pressed", String(tools.tool === kind));
    const sel = tools.selected;
    const list = tools.get();
    this.el.dataset.count = String(list.length);
    this.el.dataset.tool = tools.tool ?? "";
    this.el.dataset.selected = sel?.kind ?? "";
    this.extend.disabled = sel?.kind !== "trend";
    this.extend.setAttribute("aria-pressed", String(!!sel?.extend));
    this.del.disabled = !sel;
    this.clearAll.disabled = list.length === 0;
    if (sel && this.el.dataset.announced !== sel.id) {
      this.el.dataset.announced = sel.id;
      this.note.textContent = t("draw.added", { tool: t(labelOf(sel)) });
    }
  }

  private setMagnet(on: boolean): void {
    this.panel.chart.drawings.magnet = on;
    this.magnet.setAttribute("aria-pressed", String(on));
    try {
      localStorage.setItem(MAGNET_KEY, on ? "1" : "0");
    } catch {
      // storage blocked: the choice lasts for this session
    }
  }

  private remove(): void {
    if (this.panel.chart.drawings.deleteSelected()) this.note.textContent = t("draw.removed");
  }

  private confirmClear(): void {
    const n = this.panel.chart.drawings.get().length;
    if (!n) return;
    const picker = this.host.querySelector<HTMLSelectElement>(".chart-data");
    const symbol = picker?.selectedOptions[0]?.textContent ?? this.source;
    if (!confirm(t("draw.clearConfirm", { n, symbol }))) return;
    this.panel.chart.drawings.clear();
    this.note.textContent = t("draw.cleared");
  }

  private key(e: KeyboardEvent): void {
    const tools = this.panel.chart.drawings;
    if (isPhone() || e.defaultPrevented) return;
    const target = e.target instanceof Element ? e.target : null;
    const typing = target?.closest(
      "input, textarea, select, [contenteditable], .monaco-editor, dialog, .watchlist",
    );
    if (typing) return;
    if (e.key === "Escape" && tools.busy) {
      tools.cancel();
      e.preventDefault();
    } else if ((e.key === "Delete" || e.key === "Backspace") && tools.selected) {
      this.remove();
      e.preventDefault();
    }
  }
}

const labelOf = (d: Drawing): MessageKey => TOOLS.find((x) => x.kind === d.kind)!.label;

function loadMagnet(): boolean {
  try {
    return localStorage.getItem(MAGNET_KEY) === "1";
  } catch {
    return false;
  }
}

/** Adds the rail at the chart's left edge and keeps drawings in step with the chart's source. */
export function mountDrawingRail(
  panel: DrawingChart,
  host: HTMLElement,
  ws: Workspace,
): DrawingRail {
  const rail = new DrawingRail(panel, host);
  const body = panel.chart.el.parentElement ?? host;
  body.classList.add("has-draw-rail");
  body.prepend(rail.el);
  const prev = panel.onPick;
  panel.onPick = () => {
    prev();
    rail.sync();
  };
  ws.onChange(() => rail.sync());
  void panel.marketsReady.then(() => rail.sync());
  rail.sync();
  return rail;
}
