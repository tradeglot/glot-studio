// Chart overlays and panels from extensions. Overlays draw in the extension's sandbox on a
// recording surface; the chart replays the last operations every frame and asks again when the
// view changes, so panning never waits for an extension. Panels are tabs in the bottom panel,
// each a visible sandboxed frame where the extension renders.
import type { OverlayView } from "@glot-studio/chart";
import type { ExtensionHost } from "../extensions/host";
import { t } from "../i18n";
import type { ChartPanel } from "./chart-panel";
import { h } from "./dom";
import type { Panel } from "./panel";

type Op = [string, ...unknown[]];
const CALLS = new Set([
  "beginPath",
  "moveTo",
  "lineTo",
  "rect",
  "fill",
  "stroke",
  "fillRect",
  "fillText",
  "save",
  "restore",
]);
const PROPS = new Set(["fillStyle", "strokeStyle", "lineWidth", "globalAlpha", "font"]);
const ms = (time: number) => (time < 1e12 ? time * 1000 : time);

/** Replays recorded operations; anything that is not a known call with plain values is skipped. */
export function replay(ctx: CanvasRenderingContext2D, ops: Op[]): void {
  let depth = 0;
  for (const [name, ...args] of ops.slice(0, 5000)) {
    if (name.startsWith("=")) {
      const prop = name.slice(1);
      const v = args[0];
      if (PROPS.has(prop) && (typeof v === "string" || typeof v === "number"))
        (ctx as unknown as Record<string, unknown>)[prop] = v;
      continue;
    }
    if (!CALLS.has(name) || !args.every((a) => typeof a === "number" || typeof a === "string"))
      continue;
    if (name === "save") depth++;
    if (name === "restore") {
      if (depth === 0) continue;
      depth--;
    }
    (ctx[name as keyof CanvasRenderingContext2D] as (...a: unknown[]) => void)(...args);
  }
  while (depth-- > 0) ctx.restore();
}

function themeColors(): Record<string, string> {
  const css = getComputedStyle(document.documentElement);
  const out: Record<string, string> = {};
  for (const k of ["bg", "surface", "surface2", "border", "text", "muted", "accent", "up", "down"])
    out[k] = css.getPropertyValue(`--tg-${k}`).trim();
  return out;
}

/** Overlays see the candles only with `data.read = ["candles"]`. */
const reads = (host: ExtensionHost, ext: string) =>
  host.manifest(ext)?.permissions?.data?.read?.includes("candles") ?? false;

export function wireOverlays(host: ExtensionHost, chart: ChartPanel): void {
  let ops: Op[][] = [];
  let lastKey = "";
  let busy = false;
  const request = (view: OverlayView, key: string) => {
    const overlays = host.contributions("overlay");
    const bars = (chart.shown?.bars ?? [])
      .slice(view.first, view.last + 1)
      .map((b) => ({ ...b, time: ms(b.time) }));
    const theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    busy = true;
    lastKey = key;
    void Promise.all(
      overlays.map((o) =>
        host
          .invoke(o.ext, "overlay", o.id, { view, bars: reads(host, o.ext) ? bars : [], theme })
          .then(
            (r) => (Array.isArray(r) ? (r as Op[]) : []),
            () => [] as Op[],
          ),
      ),
    ).then((result) => {
      ops = result;
      busy = false;
      chart.chart.refresh();
    });
  };
  const painter = (ctx: CanvasRenderingContext2D, view: OverlayView) => {
    for (const list of ops) replay(ctx, list);
    // How many operations were replayed, for tests and for checking an extension by hand.
    const n = ops.reduce((sum, list) => sum + list.length, 0);
    ctx.canvas.closest(".chart-panel")?.setAttribute("data-overlay-ops", String(n));
    const key =
      JSON.stringify(view) +
      (chart.shown?.bars.length ?? 0) +
      document.documentElement.dataset.theme;
    if (!busy && key !== lastKey) request(view, key);
  };
  host.onChange(() => {
    const any = host.contributions("overlay").length > 0;
    lastKey = "";
    if (!any) ops = [];
    chart.chart.setOverlay(any ? painter : null);
  });
}

export function wirePanels(host: ExtensionHost, panel: Panel): void {
  const shown = new Set<string>();
  host.onChange(() => {
    const now = new Set<string>();
    for (const c of host.contributions("panel")) {
      const id = `ext:${c.ext}:${c.id}`;
      now.add(id);
      if (shown.has(id)) continue;
      shown.add(id);
      const body = h("div", { class: "ext-panel", "data-ext": c.ext });
      const frame = host.panelFrame(c.ext, c.id, themeColors());
      if (frame) body.append(frame);
      else body.append(h("p", { class: "muted" }, t("ext.failed", { error: c.ext })));
      panel.add({ id, title: () => c.title, body });
    }
    for (const id of [...shown])
      if (!now.has(id)) {
        shown.delete(id);
        panel.remove(id);
      }
  });
}
