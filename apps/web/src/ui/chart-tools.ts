// Puts the "/" box, the object list and the candle data on the chart: three buttons at the end of
// the drawing rail, the "/" key outside text fields, and what each command does. Phones view and
// run only, so they have none of these (the rail is hidden there).
import { formatNumber, priceDecimals, timeToIndex, type DrawingKind } from "@glot-studio/chart";
import { t, type MessageKey } from "../i18n";
import { barTime } from "../run/candle-table";
import { readCommands, type ChartCommand, type SideTab } from "../run/chart-commands";
import { isLiveValue } from "../run/live";
import { studyTitle } from "@glot-studio/run";
import type { Workspace } from "../workspace/workspace";
import { ChartCommandBox } from "./chart-command-box";
import type { ChartPanel } from "./chart-panel";
import { ChartGrid, gridLabel } from "./chart-grid";
import { ChartSide } from "./chart-side";
import { h } from "./dom";
import type { DrawingRail } from "./drawing-rail";
import { icon } from "./layout";
import { isPhone } from "./phone";
import { symbolEntries } from "./trader-bar";

export interface ChartToolActions {
  alert: () => void;
  /** `text` for the assistant, with what the chart shows; `shown` is what the user typed. */
  ask: (text: string, shown: string) => void;
}

const SIDE_ICONS: Record<SideTab, string> = {
  objects: "M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4",
  data: "M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14",
};

const DRAW: Record<DrawingKind, MessageKey> = {
  hline: "draw.hline",
  trend: "draw.trend",
  rect: "draw.rect",
  measure: "draw.measure",
};

export function mountChartTools(
  panel: ChartPanel,
  rail: DrawingRail,
  ws: Workspace,
  actions: ChartToolActions,
): { side: ChartSide; box: ChartCommandBox } {
  const chart = panel.chart;
  const bars = () => panel.shown?.bars ?? [];
  const price = (v: number) => formatNumber(v, Math.max(2, priceDecimals(bars())));
  const side = new ChartSide(panel);
  const grid = new ChartGrid(panel, ws);

  const label = (c: ChartCommand): string => {
    switch (c.id) {
      case "timeframe":
        return t("chartTools.cmd.timeframe", { tf: c.tf });
      case "symbol":
        return t("chartTools.cmd.symbol", { symbol: c.entry.symbol, source: c.entry.source });
      case "addStudy":
      case "removeStudy":
      case "toggleStudy":
        return t(`chartTools.cmd.${c.id}`, { title: c.title });
      case "tool":
        return t("chartTools.cmd.tool", { tool: t(DRAW[c.kind]) });
      case "level":
        return t("chartTools.cmd.level", { price: price(c.price) });
      case "goto":
        return t("chartTools.cmd.goto", { time: barTime(c.time) });
      case "side":
        return t(`chartTools.cmd.${c.tab}`);
      case "grid":
        return gridLabel(c.count);
      case "ask":
        return t("chartTools.cmd.ask", { text: c.text });
      default:
        return t(`chartTools.cmd.${c.id}`);
    }
  };

  /** Runs a command; returns why it could not, or null. */
  const run = (c: ChartCommand): string | null => {
    const study = (path: string) => panel.studies.current.find((s) => s.path === path);
    switch (c.id) {
      case "timeframe":
        panel.selectData(panel.pick.data, c.tf);
        break;
      case "symbol":
        panel.selectData(c.entry.value);
        break;
      case "addStudy":
        panel.studies.pin(c.path);
        break;
      case "removeStudy": {
        const row = study(c.path);
        if (row) panel.studies.remove(row);
        break;
      }
      case "toggleStudy": {
        const row = study(c.path);
        if (row) panel.studies.toggle(row);
        break;
      }
      case "tool":
        rail.selectTool(c.kind);
        break;
      case "level": {
        const last = bars()[bars().length - 1];
        if (!last) return t("chartTools.noBars");
        chart.drawings.add({ kind: "hline", points: [{ time: last.time, price: c.price }] });
        break;
      }
      case "goto":
        return goTo(c.time);
      case "side":
        side.show(c.tab);
        break;
      case "grid":
        grid.show(c.count);
        break;
      case "hideDrawings":
      case "showDrawings":
        chart.drawings.setHidden(c.id === "hideDrawings");
        break;
      case "alert":
        actions.alert();
        break;
      case "ask":
        actions.ask(`${context()}\n\n${c.text}`, c.text);
    }
    return null;
  };

  /** The chart in one line for the assistant. */
  const context = (): string => {
    const { data, timeframe } = panel.pick;
    const last = bars()[bars().length - 1];
    const symbol = symbolEntries(ws).find((e) => e.value === data);
    const name = symbol ? `${symbol.symbol} (${symbol.source})` : data;
    return [
      `Chart: ${name}${isLiveValue(data) ? `, ${timeframe}` : ""}`,
      last && `last close ${price(last.close)} at ${barTime(last.time)} UTC`,
    ]
      .filter(Boolean)
      .join(", ");
  };

  const goTo = (time: number): string | null => {
    const list = bars();
    const [first, last] = [list[0], list[list.length - 1]];
    if (!first || !last) return t("chartTools.noBars");
    // A date without a time on a weekend or before the first bar of that day still lands.
    if (time < first.time - 86_400_000 || time > last.time + 86_400_000)
      return t("chartTools.outOfRange", { from: barTime(first.time), to: barTime(last.time) });
    chart.mark(Math.max(0, Math.min(list.length - 1, Math.ceil(timeToIndex(list, time)))));
    return null;
  };

  const box = new ChartCommandBox({
    label,
    run,
    read: (q) =>
      readCommands(q, {
        symbols: symbolEntries(ws),
        live: isLiveValue(panel.pick.data),
        drawings: chart.drawings.get().length,
        studies: [...ws.files]
          .filter(([path]) => path.endsWith(".glot"))
          .map(([path, source]) => ({
            path,
            title: studyTitle(path, source),
            shown: panel.studies.current.some((s) => s.path === path),
          })),
      }),
  });

  const body = chart.el.parentElement!;
  body.append(side.el, box.el);
  const sideButtons = (["objects", "data"] as const).map((tab) => {
    const name = t(`chartTools.${tab}`);
    const b = h("button", {
      type: "button",
      class: "draw-btn",
      title: name,
      "aria-label": name,
      "aria-pressed": "false",
      "data-side": tab,
      onclick: () => side.show(side.current === tab ? null : tab),
    });
    b.append(icon(SIDE_ICONS[tab]));
    return b;
  });
  const slash = h(
    "button",
    {
      type: "button",
      class: "draw-btn draw-slash",
      title: t("chartTools.open"),
      "aria-label": t("chartTools.open"),
      "aria-keyshortcuts": "/",
      onclick: () => box.open(),
    },
    "/",
  );
  rail.el.append(
    h("span", { class: "draw-sep", "aria-hidden": "true" }),
    slash,
    ...sideButtons,
    grid.button,
  );
  side.onTab = (tab) => {
    for (const b of sideButtons) b.setAttribute("aria-pressed", String(b.dataset.side === tab));
  };

  panel.onShown = () => {
    side.refresh();
    grid.refresh();
  };
  panel.onCursor = (bar) => side.setCursor(bar);
  const events = chart.drawings.events;
  chart.drawings.events = {
    onTool: events.onTool,
    onChange: (list) => {
      events.onChange?.(list);
      side.refresh();
      grid.refresh();
    },
    onSelect: (d) => {
      events.onSelect?.(d);
      side.refresh();
    },
  };
  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const typing =
      e.target instanceof Element &&
      e.target.closest("input, textarea, select, [contenteditable], .monaco-editor, dialog");
    // A covered or closed chart has no box to open.
    if (typing || isPhone() || !body.checkVisibility({ visibilityProperty: true })) return;
    if (document.querySelector("dialog[open]")) return;
    e.preventDefault();
    box.open();
  });
  if (!isPhone()) {
    side.restore();
    grid.restore();
  }
  return { side, box };
}
