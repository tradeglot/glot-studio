// Pointer handling for user drawings: placing a drawing with the active tool (press and drag,
// or click then click), selecting, dragging a handle or the whole drawing, deleting, Esc. The
// chart forwards plot-local pointer positions here first; `false` means "not mine, pan".
import {
  hitTest,
  pointAt,
  shift,
  yToPrice,
  type Drawing,
  type DrawingKind,
  type PlotMap,
} from "./drawings";
import { defaultMeasureText, type DrawingLayer } from "./drawings-draw";

type Bars = { time: number; open: number; high: number; low: number; close: number }[];

export interface DrawingHost {
  bars(): Bars;
  /** Price pane layout of the last frame (null before the first frame with bars). */
  map(): PlotMap | null;
  redraw(): void;
}

export interface DrawingEvents {
  /** Saved drawings changed (added, moved, removed); not called for the measure tool. */
  onChange?: (list: Drawing[]) => void;
  /** Active tool changed (null: back to pointing). */
  onTool?: (tool: DrawingKind | null) => void;
  /** Selection changed. */
  onSelect?: (d: Drawing | null) => void;
}

let seq = 0;
const newId = () => `d${Date.now().toString(36)}${(seq++).toString(36)}`;

export class DrawingTools {
  private list: Drawing[] = [];
  private active: DrawingKind | null = null;
  private draft: Drawing | null = null;
  /** The draft waits for a second click (first click did not drag). */
  private waiting = false;
  private downAt = { x: 0, y: 0 };
  private measured: Drawing | null = null;
  private selectedId: string | null = null;
  private drag: { id: string; handle: number | null; x: number; y: number; orig: Drawing } | null =
    null;
  private moved = false;
  magnet = false;
  events: DrawingEvents = {};
  measureText: DrawingLayer["measureText"] = defaultMeasureText;

  constructor(private readonly host: DrawingHost) {}

  /** Replaces the drawings (a new symbol loaded); clears selection and tools in progress. */
  set(list: Drawing[]): void {
    this.list = list.map((d) => ({ ...d, points: d.points.map((p) => ({ ...p })) }));
    this.draft = null;
    this.measured = null;
    this.select(null);
    this.host.redraw();
  }

  get(): Drawing[] {
    return this.list;
  }

  get tool(): DrawingKind | null {
    return this.active;
  }

  get selected(): Drawing | null {
    return this.list.find((d) => d.id === this.selectedId) ?? null;
  }

  /** Busy: a tool, a drawing in progress, a measure or a selection that Esc would clear. */
  get busy(): boolean {
    return !!(this.active || this.draft || this.measured || this.selectedId);
  }

  setTool(tool: DrawingKind | null): void {
    this.draft = null;
    this.waiting = false;
    this.active = tool;
    if (tool) this.select(null);
    this.events.onTool?.(tool);
    this.host.redraw();
  }

  /** Esc: drops the drawing in progress, the tool, the measure and the selection. */
  cancel(): void {
    this.measured = null;
    if (this.active || this.draft) this.setTool(null);
    this.select(null);
    this.host.redraw();
  }

  deleteSelected(): boolean {
    return this.selectedId !== null && this.remove(this.selectedId);
  }

  /** Removes one drawing (the object list); false when it is not there. */
  remove(id: string): boolean {
    if (!this.list.some((d) => d.id === id)) return false;
    this.list = this.list.filter((d) => d.id !== id);
    if (this.selectedId === id) this.select(null);
    this.changed();
    return true;
  }

  /** Adds a finished drawing and selects it (a line typed at a price). */
  add(d: Omit<Drawing, "id">): void {
    const made: Drawing = { ...d, id: newId() };
    this.list.push(made);
    this.changed();
    this.select(made.id);
    this.host.redraw();
  }

  /** Selects a visible drawing by id, as a click on it does. */
  pick(id: string): void {
    if (!this.list.some((d) => d.id === id && !d.hidden)) return;
    this.select(id);
    this.host.redraw();
  }

  /** Hides or shows drawings: one, or all of them without `id`. */
  setHidden(on: boolean, id?: string): void {
    for (const d of this.list) {
      if (id !== undefined && d.id !== id) continue;
      if (on) d.hidden = true;
      else delete d.hidden;
      if (on && this.selectedId === d.id) this.select(null);
    }
    this.changed();
  }

  clear(): void {
    this.list = [];
    this.measured = null;
    this.select(null);
    this.changed();
  }

  /** Turns "extend right" on or off for a trend line. */
  setExtend(id: string, on: boolean): void {
    const d = this.list.find((x) => x.id === id);
    if (!d || d.kind !== "trend") return;
    d.extend = on;
    this.changed();
    this.events.onSelect?.(this.selected);
  }

  layer(): DrawingLayer {
    return {
      items: this.list,
      draft: this.draft,
      measured: this.measured,
      selected: this.selectedId,
      measureText: this.measureText,
    };
  }

  /** Whether a pointer at (x, y) would grab a drawing (for the cursor). */
  over(x: number, y: number): boolean {
    const m = this.host.map();
    return !!m && !!hitTest(this.list, x, y, this.host.bars(), m);
  }

  down(x: number, y: number): boolean {
    const m = this.host.map();
    if (!m || x > m.plotW || y > m.mainH) return false;
    const bars = this.host.bars();
    if (this.active) {
      const p = pointAt(x, y, bars, m, this.magnet);
      if (this.draft && this.waiting) {
        this.draft.points[1] = p;
        this.finish();
      } else if (this.active === "hline") {
        this.draft = { id: newId(), kind: "hline", points: [p] };
        this.finish();
      } else {
        this.draft = { id: newId(), kind: this.active, points: [p, { ...p }] };
        this.downAt = { x, y };
        this.waiting = false;
      }
      return true;
    }
    const hit = hitTest(this.list, x, y, bars, m);
    if (hit) {
      const d = this.list.find((o) => o.id === hit.id)!;
      this.select(hit.id);
      this.drag = { id: hit.id, handle: hit.handle, x, y, orig: structuredClone(d) };
      this.moved = false;
      this.host.redraw();
      return true;
    }
    if (this.selectedId || this.measured) {
      this.measured = null;
      this.select(null);
      this.host.redraw();
    }
    return false;
  }

  move(x: number, y: number): boolean {
    const m = this.host.map();
    if (!m) return false;
    const bars = this.host.bars();
    if (this.draft) {
      this.draft.points[1] = pointAt(x, y, bars, m, this.magnet);
      this.host.redraw();
      return true;
    }
    if (!this.drag) return false;
    const d = this.list.find((o) => o.id === this.drag!.id);
    if (!d) return false;
    if (Math.hypot(x - this.drag.x, y - this.drag.y) > 2) this.moved = true;
    const o = this.drag.orig;
    if (this.drag.handle !== null) {
      d.points[this.drag.handle] = pointAt(x, y, bars, m, this.magnet);
    } else {
      const dBars = Math.round((x - this.drag.x) / m.barWidth);
      const dPrice = yToPrice(y, m) - yToPrice(this.drag.y, m);
      d.points = shift(o, bars, d.kind === "hline" ? 0 : dBars, dPrice);
    }
    this.host.redraw();
    return true;
  }

  up(x: number, y: number): boolean {
    if (this.draft) {
      if (!this.waiting && Math.hypot(x - this.downAt.x, y - this.downAt.y) < 4) {
        this.waiting = true; // a click: the second click sets the end
        return true;
      }
      if (!this.waiting) this.finish();
      return true;
    }
    if (!this.drag) return false;
    if (this.moved) this.changed();
    this.drag = null;
    return true;
  }

  private finish(): void {
    const d = this.draft!;
    this.draft = null;
    this.waiting = false;
    if (d.kind === "measure") this.measured = d;
    else {
      this.list.push(d);
      this.changed();
    }
    this.setTool(null);
    if (d.kind !== "measure") this.select(d.id);
    this.host.redraw();
  }

  private select(id: string | null): void {
    if (id === this.selectedId) return;
    this.selectedId = id;
    this.events.onSelect?.(this.selected);
  }

  private changed(): void {
    this.events.onChange?.(this.list);
    this.host.redraw();
  }
}
