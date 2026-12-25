// The camera on the chart toolbar: a PNG of the chart as it is on the screen, to download or
// copy. The chart is several canvases with HTML over them (legend, indicator names, program
// tables, the "Sample data" label, the attribution logo), so the picture is painted from what is
// laid out now. A line on top says which market, timeframe and source it shows, and when.
import { t } from "../i18n";
import { isLiveValue } from "../run/live";
import type { Workspace } from "../workspace/workspace";
import type { ChartPanel } from "./chart-panel";
import { h } from "./dom";
import { icon } from "./layout";
import { toast } from "./toast";
import { symbolEntries } from "./trader-bar";

const CAMERA = "M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.25 3.25 0 100-6.5 3.25 3.25 0 000 6.5z";
const HEAD = 36;
/** Controls over the chart: not part of the picture. */
const CONTROLS =
  ".draw-rail, .session-strip, .study-actions, .chart-side, .chart-command, button, select, input";

/** `glot-chart_BTC-USDT_M15_2026-12-25_1530.png`, in UTC. */
export function snapshotName(symbol: string, timeframe: string | null, now: Date): string {
  const at = now.toISOString().slice(0, 16).replace("T", "_").replace(":", "");
  // Plain letters only: some systems drop or garble the others in file names.
  const part = (s: string) =>
    s
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/đ/gi, "d")
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  return ["glot-chart", part(symbol), timeframe, at].filter(Boolean).join("_") + ".png";
}

export interface Picture {
  symbol: string;
  timeframe: string | null;
  source: string;
  now: Date;
}

/** Paints `root` as laid out now, under a line that names what it shows. */
export function paintChart(root: HTMLElement, about: Picture): HTMLCanvasElement {
  const box = root.getBoundingClientRect();
  const rail = root.querySelector(".draw-rail")?.getBoundingClientRect();
  const left = rail && rail.width ? rail.right : box.left;
  const strip = root.querySelector(".session-strip")?.getBoundingClientRect();
  const height = (strip && strip.height ? strip.top : box.bottom) - box.top;
  const width = box.right - left;
  const scale = Math.max(2, window.devicePixelRatio || 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round((height + HEAD) * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  const css = getComputedStyle(root);
  const token = (name: string) => css.getPropertyValue(name).trim();
  ctx.fillStyle = token("--tg-bg");
  ctx.fillRect(0, 0, width, height + HEAD);
  paintHead(ctx, width, about, token);
  ctx.translate(-left, HEAD - box.top);
  ctx.beginPath();
  ctx.rect(left, box.top, width, height);
  ctx.clip();
  paint(ctx, root);
  return canvas;
}

function paintHead(
  ctx: CanvasRenderingContext2D,
  width: number,
  about: Picture,
  token: (name: string) => string,
): void {
  const font = token("--tg-font-ui") || "sans-serif";
  ctx.textBaseline = "middle";
  const y = HEAD / 2;
  const at = `${about.now.toISOString().slice(0, 16).replace("T", " ")} UTC`;
  ctx.font = `12px ${font}`;
  const right = width - 12 - ctx.measureText(at).width;
  ctx.fillStyle = token("--tg-muted");
  ctx.fillText(at, right, y);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, right - 12, HEAD);
  ctx.clip();
  ctx.font = `600 14px ${font}`;
  ctx.fillStyle = token("--tg-text");
  ctx.fillText(about.symbol, 12, y);
  const x = 12 + ctx.measureText(about.symbol).width + 10;
  ctx.font = `12px ${font}`;
  ctx.fillStyle = token("--tg-muted");
  ctx.fillText([about.timeframe, about.source].filter(Boolean).join(" · "), x, y);
  ctx.restore();
  ctx.fillStyle = token("--tg-border");
  ctx.fillRect(0, HEAD - 1, width, 1);
}

/** Draws an element and what is in it, in page order. */
function paint(ctx: CanvasRenderingContext2D, el: Element): void {
  if (el.matches(CONTROLS)) return;
  const s = getComputedStyle(el);
  if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return;
  ctx.save();
  ctx.globalAlpha *= Number(s.opacity);
  const r = el.getBoundingClientRect();
  if (el instanceof HTMLCanvasElement || el instanceof HTMLImageElement) {
    if (r.width && r.height) ctx.drawImage(el, r.left, r.top, r.width, r.height);
  } else {
    paintBox(ctx, r, s);
    if (s.overflowX !== "visible" || s.overflowY !== "visible") {
      ctx.beginPath();
      ctx.rect(r.left, r.top, r.width, r.height);
      ctx.clip();
    }
    for (const node of el.childNodes) {
      if (node instanceof Element) paint(ctx, node);
      else if (node instanceof Text) paintText(ctx, node, s);
    }
  }
  ctx.restore();
}

function paintBox(ctx: CanvasRenderingContext2D, r: DOMRect, s: CSSStyleDeclaration): void {
  const line = parseFloat(s.borderTopWidth) || 0;
  const radius = Math.min(parseFloat(s.borderTopLeftRadius) || 0, r.height / 2);
  ctx.beginPath();
  ctx.roundRect(r.left + line / 2, r.top + line / 2, r.width - line, r.height - line, radius);
  ctx.fillStyle = s.backgroundColor;
  ctx.fill();
  if (!line || s.borderTopStyle === "none") return;
  ctx.lineWidth = line;
  ctx.strokeStyle = s.borderTopColor;
  ctx.stroke();
}

/** Text where the browser put it: one run per line. */
function paintText(ctx: CanvasRenderingContext2D, node: Text, s: CSSStyleDeclaration): void {
  if (!node.data.trim()) return;
  ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  ctx.fillStyle = s.color;
  ctx.textBaseline = "middle";
  const range = document.createRange();
  let run = { text: "", x: 0, y: 0 };
  const flush = () => run.text.trim() && ctx.fillText(run.text, run.x, run.y);
  let i = 0;
  for (const ch of node.data) {
    range.setStart(node, i);
    range.setEnd(node, (i += ch.length));
    const r = range.getClientRects()[0];
    if (!r || !r.width) continue;
    const y = r.top + r.height / 2;
    if (run.text && Math.abs(y - run.y) < 2) run.text += ch;
    else {
      flush();
      run = { text: ch, x: r.left, y };
    }
  }
  flush();
}

const toPng = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG"))), "image/png"),
  );

/** Adds the camera with its two choices before the toolbar's layout buttons. */
export function mountSnapshot(panel: ChartPanel, ws: Workspace): void {
  const root = panel.chart.el.parentElement!;
  const take = () => {
    const { data, timeframe } = panel.pick;
    const entry = symbolEntries(ws).find((e) => e.value === data);
    const about: Picture = {
      symbol: entry?.symbol ?? data,
      timeframe: isLiveValue(data) ? timeframe : null,
      source: entry?.source ?? "",
      now: new Date(),
    };
    const file = snapshotName(about.symbol, about.timeframe, about.now);
    return { file, png: toPng(paintChart(root, about)) };
  };
  /** Runs one choice; a chart without candles has nothing to show. */
  const act = async (fn: () => Promise<void>) => {
    menu.hidePopover();
    if (!panel.shown?.bars.length) return toast(t("snapshot.empty"), "problem");
    try {
      await fn();
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      toast(t("snapshot.failed", { reason }), "problem");
    }
  };
  const download = () =>
    act(async () => {
      const { file, png } = take();
      const url = URL.createObjectURL(await png);
      h("a", { href: url, download: file }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(t("snapshot.downloaded", { file }), "note");
    });
  const copy = () =>
    act(async () => {
      try {
        // The promise goes in as it is: Safari allows the copy only within the click itself.
        await navigator.clipboard.write([new ClipboardItem({ "image/png": take().png })]);
      } catch {
        return toast(t("snapshot.copyFailed"), "problem");
      }
      toast(t("snapshot.copied"), "note");
    });
  const choice = (action: string, label: string, run: () => void) =>
    h("button", { type: "button", class: "btn", "data-action": action, onclick: run }, label);
  const menu = h(
    "div",
    { class: "snapshot-menu", popover: "auto", id: "snapshot-menu" },
    choice("snapshot-download", t("snapshot.download"), () => void download()),
    choice("snapshot-copy", t("snapshot.copy"), () => void copy()),
  );
  const button = h(
    "button",
    {
      type: "button",
      class: "area-toggle snapshot",
      "data-action": "snapshot",
      title: t("snapshot.button"),
      "aria-label": t("snapshot.button"),
      popovertarget: "snapshot-menu",
    },
    icon(CAMERA),
  );
  menu.addEventListener("toggle", () => {
    if (!menu.matches(":popover-open")) return;
    const r = button.getBoundingClientRect();
    menu.style.top = `${r.bottom + 4}px`;
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    menu.querySelector("button")?.focus();
  });
  panel.toolbar.querySelector(".area-toggle.expand")!.before(button);
  document.body.append(menu);
}
