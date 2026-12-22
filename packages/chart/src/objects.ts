// Program drawing objects on the price pane: boxes, lines, polylines and labels (Glot draw.md §11.7).
// Coordinates are bar indexes (the app maps `bar_time` objects to bars). Colors a program sets
// are drawn as written; defaults come from the theme tokens.
import { resolveColor } from "./marks";
import type { ChartTheme } from "./theme";
import type { ChartBox, ChartLabel, ChartLine, ChartPolyline } from "./types";

type Scale = (v: number) => number;

/** Font size in px for a Glot `size` word. */
export function fontPx(size: string): number {
  switch (size) {
    case "tiny":
      return 9;
    case "small":
      return 10;
    case "large":
      return 14;
    case "huge":
      return 18;
    case "normal":
      return 12;
    default:
      return 11;
  }
}

function dash(ctx: CanvasRenderingContext2D, style: string): void {
  ctx.setLineDash(style === "dashed" ? [6, 4] : style === "dotted" ? [2, 3] : []);
}

/** Rectangles with an optional fill, border and centered text. */
export function drawBoxes(
  ctx: CanvasRenderingContext2D,
  boxes: ChartBox[],
  th: ChartTheme,
  x: Scale,
  y: Scale,
  plotW: number,
): void {
  for (const bx of boxes) {
    if (bx.top === null || bx.bottom === null) continue;
    let x1 = x(Math.min(bx.left, bx.right));
    let x2 = x(Math.max(bx.left, bx.right));
    if (bx.extend === "left" || bx.extend === "both") x1 = 0;
    if (bx.extend === "right" || bx.extend === "both") x2 = plotW;
    if (x2 < 0 || x1 > plotW) continue;
    const y1 = y(Math.max(bx.top, bx.bottom));
    const y2 = y(Math.min(bx.top, bx.bottom));
    const bg = resolveColor(bx.bgcolor, th);
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
    } else {
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = th.accent;
      ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
      ctx.globalAlpha = 1;
    }
    if (bx.borderWidth > 0) {
      ctx.strokeStyle = resolveColor(bx.borderColor, th) ?? th.muted;
      ctx.lineWidth = bx.borderWidth;
      dash(ctx, bx.borderStyle);
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      dash(ctx, "solid");
      ctx.lineWidth = 1;
    }
    if (bx.text) {
      ctx.fillStyle = resolveColor(bx.textColor, th) ?? th.text;
      ctx.font = `${fontPx(bx.textSize)}px ${th.font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(bx.text, (x1 + x2) / 2, (y1 + y2) / 2);
      ctx.textAlign = "start";
    }
  }
}

/** Segments, extended to the pane edges when asked. */
export function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: ChartLine[],
  th: ChartTheme,
  x: Scale,
  y: Scale,
  plotW: number,
): void {
  for (const l of lines) {
    if (l.y1 === null || l.y2 === null) continue;
    let [ax, ay, bx, by] = [x(l.x1), y(l.y1), x(l.x2), y(l.y2)];
    const slope = bx === ax ? 0 : (by - ay) / (bx - ax);
    const left = l.extend === "left" || l.extend === "both";
    const right = l.extend === "right" || l.extend === "both";
    if (ax > bx) [ax, ay, bx, by] = [bx, by, ax, ay];
    if (left && bx !== ax) [ay, ax] = [ay - slope * ax, 0];
    if (right && bx !== ax) [by, bx] = [by + slope * (plotW - bx), plotW];
    if (bx < 0 || ax > plotW) continue;
    ctx.strokeStyle = resolveColor(l.color, th) ?? th.muted;
    ctx.lineWidth = Math.max(1, l.width);
    dash(ctx, l.style);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    dash(ctx, "solid");
    ctx.lineWidth = 1;
  }
}

const POINTER = 6;
const PAD = 4;

/** Text boxes anchored at a bar and price, with a pointer for the `label_*` styles. */
export function drawLabels(
  ctx: CanvasRenderingContext2D,
  labels: ChartLabel[],
  th: ChartTheme,
  x: Scale,
  y: Scale,
  plotW: number,
): void {
  ctx.textBaseline = "middle";
  for (const lb of labels) {
    if (lb.y === null) continue;
    const px = x(lb.x);
    if (px < -200 || px > plotW + 200) continue;
    const py = y(lb.y);
    const size = fontPx(lb.size);
    ctx.font = `${size}px ${th.font}`;
    const rows = lb.text.split("\n");
    const lineH = Math.round(size * 1.3);
    const w = Math.max(...rows.map((r) => ctx.measureText(r).width)) + 2 * PAD;
    const hgt = rows.length * lineH + 2 * PAD;
    const textOnly = lb.style === "none";
    let bx = px - w / 2;
    let by = py - hgt / 2;
    if (lb.style === "label_down") by = py - POINTER - hgt;
    else if (lb.style === "label_up") by = py + POINTER;
    else if (lb.style === "label_left") bx = px + POINTER;
    else if (lb.style === "label_right") bx = px - POINTER - w;
    if (!textOnly) {
      ctx.fillStyle = resolveColor(lb.color, th) ?? th.accent;
      ctx.beginPath();
      ctx.rect(bx, by, w, hgt);
      pointer(ctx, lb.style, px, py, bx, by, w, hgt);
      ctx.fill();
    }
    ctx.fillStyle = resolveColor(lb.textColor, th) ?? th.text;
    ctx.textAlign = "center";
    rows.forEach((r, k) => ctx.fillText(r, bx + w / 2, by + PAD + lineH * (k + 0.5)));
    ctx.textAlign = "start";
  }
}

function pointer(
  ctx: CanvasRenderingContext2D,
  style: string,
  px: number,
  py: number,
  bx: number,
  by: number,
  w: number,
  h: number,
): void {
  const tri = (pts: number[]) => {
    ctx.moveTo(pts[0]!, pts[1]!);
    ctx.lineTo(pts[2]!, pts[3]!);
    ctx.lineTo(pts[4]!, pts[5]!);
    ctx.closePath();
  };
  if (style === "label_down") tri([px - POINTER, by + h, px + POINTER, by + h, px, py]);
  else if (style === "label_up") tri([px - POINTER, by, px + POINTER, by, px, py]);
  else if (style === "label_left") tri([bx, py - POINTER, bx, py + POINTER, px, py]);
  else if (style === "label_right") tri([bx + w, py - POINTER, bx + w, py + POINTER, px, py]);
}

/** `polyline.new`: a path through the points, closed and filled when the program says so;
 * `curved` draws a smooth curve through the points. */
export function drawPolylines(
  ctx: CanvasRenderingContext2D,
  polys: ChartPolyline[],
  th: ChartTheme,
  x: Scale,
  y: Scale,
): void {
  for (const p of polys) {
    const pts = p.points.filter((q): q is { x: number; y: number } => q.y !== null);
    if (pts.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(x(pts[0]!.x), y(pts[0]!.y));
    for (let k = 1; k < pts.length; k++) {
      const q = pts[k]!;
      if (p.curved) {
        const m = pts[k - 1]!;
        const mx = (x(m.x) + x(q.x)) / 2;
        ctx.quadraticCurveTo(x(m.x), y(m.y), mx, (y(m.y) + y(q.y)) / 2);
        if (k === pts.length - 1) ctx.lineTo(x(q.x), y(q.y));
      } else {
        ctx.lineTo(x(q.x), y(q.y));
      }
    }
    if (p.closed) ctx.closePath();
    const fill = resolveColor(p.fillColor, th);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.strokeStyle = resolveColor(p.lineColor, th) ?? th.muted;
    ctx.lineWidth = Math.max(1, p.lineWidth);
    dash(ctx, p.lineStyle);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
  }
}
