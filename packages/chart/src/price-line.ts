// Host price lines on the price pane: order levels such as a position's entry, stop and target,
// or a pending order's price. Each line spans the plot with a label at its right end. Lines the
// host marks `draggable` can be moved up or down with the pointer; on release the chart calls
// `onDrop(line, price)` and draws the line at its own price again, so the host decides: it
// either sets the moved line (accepted) or leaves it (refused, the line snaps back).
import { priceToY, yToPrice, type PlotMap } from "./drawings";
import type { ChartTheme } from "./theme";

/**
 * entry: solid muted; stop: dashed sell color; target: dashed buy color; pending: dotted;
 * alert: a price alert level, dash-dot in the muted color.
 */
export type PriceLineKind = "entry" | "stop" | "target" | "pending" | "alert";

export interface PriceLine {
  id: string;
  price: number;
  /** Text at the right end, as the host formats it ("4,096.00 SL"). */
  label: string;
  kind: PriceLineKind;
  /** Side of the order a pending line belongs to (its color); others ignore it. */
  side?: "buy" | "sell";
  draggable?: boolean;
}

export interface PriceLineLayer {
  lines: PriceLine[];
  /** The line being dragged and the price under the pointer. */
  drag: { id: string; price: number } | null;
}

export interface PriceLineHost {
  map(): PlotMap | null;
  redraw(): void;
}

/** Pixels above or below a line that still grab it. */
export const GRAB_PX = 5;

/** The draggable line nearest to `y` within `tol` pixels, or null. */
export function lineAt(lines: PriceLine[], y: number, m: PlotMap, tol = GRAB_PX): PriceLine | null {
  let best: PriceLine | null = null;
  let dist = tol + 1;
  for (const l of lines) {
    if (!l.draggable) continue;
    const d = Math.abs(priceToY(l.price, m) - y);
    if (d <= tol && d < dist) {
      best = l;
      dist = d;
    }
  }
  return best;
}

/** Color and dash of a line, from the theme only. */
export function lineStyle(
  l: PriceLine,
  th: ChartTheme,
): { color: string; on: string; dash: number[] } {
  const buy = th.buy || th.up;
  const sell = th.sell || th.down;
  switch (l.kind) {
    case "stop":
      return { color: sell, on: th.onCandle, dash: [6, 4] };
    case "target":
      return { color: buy, on: th.onCandle, dash: [6, 4] };
    case "pending":
      return { color: l.side === "sell" ? sell : buy, on: th.onCandle, dash: [2, 3] };
    case "alert":
      return { color: th.muted, on: th.bg, dash: [8, 3, 2, 3] };
    default:
      return { color: th.muted, on: th.bg, dash: [] };
  }
}

export function drawPriceLines(
  ctx: CanvasRenderingContext2D,
  layer: PriceLineLayer,
  m: PlotMap,
  th: ChartTheme,
): void {
  ctx.save();
  ctx.font = `11px ${th.mono}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const l of layer.lines) {
    const price = layer.drag?.id === l.id ? layer.drag.price : l.price;
    const y = Math.round(priceToY(price, m)) + 0.5;
    if (y < 0 || y > m.mainH) continue;
    const s = lineStyle(l, th);
    ctx.strokeStyle = s.color;
    ctx.lineWidth = layer.drag?.id === l.id ? 2 : 1;
    ctx.setLineDash(s.dash);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(m.plotW, y);
    ctx.stroke();
    ctx.setLineDash([]);
    const w = Math.ceil(ctx.measureText(l.label).width) + 12;
    const x = Math.max(0, m.plotW - w - 4);
    const ly = Math.min(m.mainH - 9, Math.max(9, y)); // keep the label inside the pane
    ctx.fillStyle = s.color;
    ctx.fillRect(x, ly - 8, w, 16);
    ctx.fillStyle = s.on;
    ctx.fillText(l.label, x + 6, ly);
  }
  ctx.restore();
}

/** Pointer handling for the host's price lines; `false` from a handler means "not mine". */
export class PriceLines {
  private list: PriceLine[] = [];
  private drag: { id: string; price: number } | null = null;
  /** A draggable line was released at `price` (only when it moved). */
  onDrop: ((line: PriceLine, price: number) => void) | null = null;

  constructor(private readonly host: PriceLineHost) {}

  set(lines: PriceLine[]): void {
    this.list = lines.map((l) => ({ ...l }));
    if (this.drag && !this.list.some((l) => l.id === this.drag!.id)) this.drag = null;
    this.host.redraw();
  }

  get(): PriceLine[] {
    return this.list;
  }

  /** Whether a pointer at (x, y) would grab a line (for the cursor). */
  over(x: number, y: number): boolean {
    const m = this.host.map();
    return !!m && x <= m.plotW && !!lineAt(this.list, y, m);
  }

  /** Plot-local y of each line in the last frame (null when off the pane or before a frame). */
  positions(): { id: string; kind: PriceLineKind; y: number | null }[] {
    const m = this.host.map();
    return this.list.map((l) => {
      const y = m ? priceToY(l.price, m) : null;
      return { id: l.id, kind: l.kind, y: y !== null && y >= 0 && y <= m!.mainH ? y : null };
    });
  }

  layer(): PriceLineLayer {
    return { lines: this.list, drag: this.drag };
  }

  down(x: number, y: number): boolean {
    const m = this.host.map();
    if (!m || x > m.plotW || y > m.mainH) return false;
    const l = lineAt(this.list, y, m);
    if (!l) return false;
    this.drag = { id: l.id, price: l.price };
    this.host.redraw();
    return true;
  }

  move(_x: number, y: number): boolean {
    const m = this.host.map();
    if (!this.drag || !m) return false;
    this.drag.price = yToPrice(Math.min(m.mainH, Math.max(0, y)), m);
    this.host.redraw();
    return true;
  }

  up(): boolean {
    if (!this.drag) return false;
    const { id, price } = this.drag;
    this.drag = null;
    const l = this.list.find((x) => x.id === id);
    this.host.redraw();
    if (l && price !== l.price) this.onDrop?.(l, price);
    return true;
  }

  /** Drops a drag in progress without calling `onDrop` (Esc). */
  cancel(): void {
    if (!this.drag) return;
    this.drag = null;
    this.host.redraw();
  }
}
