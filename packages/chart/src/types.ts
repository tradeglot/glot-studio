// Data the chart draws. Times are Unix ms UTC; prices are numbers for drawing only (the
// engine's decimal strings stay the source of truth for anything shown as money).

export interface Bar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Traded volume, where the source has it (shown in tables, not drawn). */
  volume?: number;
}

export interface LineSeries {
  name: string;
  /** One value per bar; null where the series is `na`. */
  values: (number | null)[];
  /** Overlay on price (true) or in the lower pane (false). */
  overlay: boolean;
  /** The program's `color =` per bar (see `ProgramColor`); null keeps the theme color. */
  colors?: (string | null)[];
  /** `line` (default), `step`, `histogram`, `area`, `columns`, `circles`, `cross`, or `hline`
   * (an `hline` level, drawn across the pane in `lineStyle`). */
  style?: string;
  /** Pixels; for histogram/columns the relative bar width 1..8. */
  linewidth?: number;
  /** Bars the values are shifted right (negative: left). */
  offset?: number;
  /** Base of histogram, area and columns. */
  histbase?: number;
  /** Line and step: connect across `na` bars (default true). */
  join?: boolean;
  /** Draw only the last N bars. */
  showLast?: number | null;
  /** `display = none`: kept for fills and the data window, not drawn. */
  hidden?: boolean;
  /** `hline` dash style: `solid`, `dashed` (default), `dotted`. */
  lineStyle?: string;
}

/** `plotcandle` (`bars = false`) or `plotbar` (`bars = true`): extra candles or OHLC bars. */
export interface CandleSeries {
  name: string;
  open: (number | null)[];
  high: (number | null)[];
  low: (number | null)[];
  close: (number | null)[];
  colors?: (ProgramColor | null)[];
  wickColors?: (ProgramColor | null)[];
  borderColors?: (ProgramColor | null)[];
  bars: boolean;
  overlay: boolean;
}

/** `bgcolor`: the background of each bar column in its pane. */
export interface BackgroundSeries {
  colors: (ProgramColor | null)[];
  overlay: boolean;
}

/**
 * A color the program chose: `#RRGGBB`, `#RRGGBBAA`, a CSS color name, or a theme name
 * (`up`, `down`, `accent`, `neutral`, `text`, `background`). Program colors are the author's content and are drawn as
 * written; the chart's own chrome keeps the brand tokens.
 */
export type ProgramColor = string;

/** `plotshape`: a mark on each bar where `values[i]` is true. */
export interface ShapeSeries {
  name: string;
  values: boolean[];
  /** `triangle_up`, `triangle_down`, `arrow_up`, `arrow_down`, `circle`, `square`, `diamond`,
   * `cross`, `x_cross`, `label_up`, `label_down`, `flag`. */
  shape: string;
  /** `above_bar`, `below_bar`, `top` or `bottom`. */
  at: string;
  text?: string;
  colors?: (ProgramColor | null)[];
  /** `tiny`, `small` (default), `normal`, `large`, `huge`. */
  size?: string;
  textColor?: ProgramColor | null;
  offset?: number;
  /** `plotchar`: the character drawn instead of a shape. */
  char?: string | null;
  /** False: drawn in the lower pane (an `overlay = false` program). */
  overlay?: boolean;
}

/** `fill`: the area between two line series (by name), colored per bar. */
export interface FillSeries {
  name: string;
  a: string;
  b: string;
  colors: (ProgramColor | null)[];
  /** Gradient fill: per bar, `colors` sit at `top` and `bottomColors` at `bottom`. */
  gradient?: {
    top: (number | null)[];
    bottom: (number | null)[];
    bottomColors: (ProgramColor | null)[];
  };
}

export interface TradeMark {
  side: "buy" | "sell";
  entryTime: number;
  entryPrice: number;
  exitTime: number;
  exitPrice: number;
}

/** A program's `label.new` (draw.md §11.7); `x` is a bar index (may be past the last bar). */
export interface ChartLabel {
  x: number;
  y: number | null;
  text: string;
  /** `label_down`, `label_up`, `label_left`, `label_right`, `label_center`, `none`, ... */
  style: string;
  color: ProgramColor | null;
  textColor: ProgramColor | null;
  /** `tiny`, `small`, `normal`, `large`, `huge`, `auto`. */
  size: string;
}

export interface ChartLine {
  x1: number;
  y1: number | null;
  x2: number;
  y2: number | null;
  /** `none`, `left`, `right`, `both`. */
  extend: string;
  color: ProgramColor | null;
  /** `solid`, `dashed`, `dotted`. */
  style: string;
  width: number;
}

export interface ChartBox {
  left: number;
  top: number | null;
  right: number;
  bottom: number | null;
  extend: string;
  borderColor: ProgramColor | null;
  borderWidth: number;
  borderStyle: string;
  bgcolor: ProgramColor | null;
  text: string;
  textColor: ProgramColor | null;
  textSize: string;
}

export interface ChartTableCell {
  column: number;
  row: number;
  text: string;
  textColor: ProgramColor | null;
  bgcolor: ProgramColor | null;
  /** `left`, `center`, `right`. */
  halign: string;
  size: string;
  /** `table.merge_cells`: columns and rows this cell spans (default 1). */
  colspan?: number;
  rowspan?: number;
}

/** A table pinned to the chart frame at one of nine positions (`top_right`, ...). */
export interface ChartTable {
  position: string;
  columns: number;
  rows: number;
  bgcolor: ProgramColor | null;
  borderColor: ProgramColor | null;
  borderWidth: number;
  frameColor: ProgramColor | null;
  frameWidth: number;
  cells: ChartTableCell[];
}

/** `polyline.new`: points in bar indexes and prices. */
export interface ChartPolyline {
  points: { x: number; y: number | null }[];
  closed: boolean;
  curved: boolean;
  lineColor: ProgramColor | null;
  fillColor: ProgramColor | null;
  lineStyle: string;
  lineWidth: number;
}

/** Drawing objects left after the last bar. */
export interface ChartObjects {
  labels: ChartLabel[];
  lines: ChartLine[];
  boxes: ChartBox[];
  polylines?: ChartPolyline[];
  tables: ChartTable[];
}

export interface ChartData {
  bars: Bar[];
  series: LineSeries[];
  trades: TradeMark[];
  shapes?: ShapeSeries[];
  fills?: FillSeries[];
  candles?: CandleSeries[];
  backgrounds?: BackgroundSeries[];
  /** `barcolor`: the color of each chart candle, null keeps blue up / orange down. */
  barColors?: (ProgramColor | null)[];
  objects?: ChartObjects;
  /** Shown top-left, for example "Sample data" (brand rule 8). */
  label?: string;
}

export interface ChartOptions {
  /** Glot Charts attribution, on by default (CLAUDE.md). */
  attributionLogo?: boolean;
  /** Called with the bar index under a click. */
  onBarClick?: (bar: number) => void;
  /** Series values after OHLC in the legend (default true); off when the host lists them. */
  seriesInLegend?: boolean;
  /** Called with the bar the legend shows (hovered, marked or last), for host legends. */
  onCursor?: (bar: number) => void;
  /** URL of the attribution image (default `/brand/glot-charts-attribution.svg`). */
  attributionSrc?: string;
  /** Empty space right of the last bar in pixels, room to draw ahead (default 80). */
  rightSpace?: number;
  /** Dashed line and axis label at the last close (default true). */
  lastPriceLine?: boolean;
}
