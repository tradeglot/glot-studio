// Shared scripts whose code is hidden, as studies on the chart. They run on the server on the
// chart's own bars; only the result comes back. A study is pinned under a pseudo path,
// `library:<owner>/<slug>`; what it needs to run is remembered in localStorage.
import type { ChartObjects } from "@glot-studio/chart";
import type { DataProfile } from "@glot-studio/engine-client";
import type { GlotReport } from "../backtest/report";
import type { HostedRun, InputValue, RunRequest } from "../library/api";
import { t } from "../i18n";
import { drawing } from "./drawing";
import { chartObjects } from "./objects";
import type { RecordedPlot } from "./session";
import type { StudyRow } from "../ui/studies-view";
import { studySeriesNames, type StudyDrawing } from "./studies";

const HOSTED_PREFIX = "library:";
export const isHosted = (path: string) => path.startsWith(HOSTED_PREFIX);
export const hostedPath = (s: { owner: string; slug: string }) =>
  `${HOSTED_PREFIX}${s.owner}/${s.slug}`;

/** The server runs at most this many bars, the latest ones. */
export const HOSTED_BARS = 5000;
/** On live data a script runs again at most this often: runs per script and day are limited. */
export const HOSTED_EVERY_MS = 30 * 60_000;

export interface HostedStudy {
  id: string;
  title: string;
  kind: string;
  inputs: Record<string, InputValue>;
  profile: DataProfile;
}

export interface ChartBars {
  /** The data picker's value and timeframe; a change runs the script again. */
  key: string;
  symbol: string;
  csv: string;
  bars: { time: number; open: number; high: number; low: number; close: number }[];
}

interface Run {
  key: string;
  /** Open time of the last bar sent, and when the run was started. */
  last: number;
  at: number;
  times: number[];
  /** Kept when it fails too, so redraws do not use up the day's runs. */
  result: Promise<HostedRun>;
}

const KEY = "glot-studio.library";
type Runner = (id: string, body: RunRequest) => Promise<{ run: HostedRun }>;

function load(): Record<string, HostedStudy> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, HostedStudy>;
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

/** The header and the last `max` rows of a bar file. */
export function lastBars(csv: string, max = HOSTED_BARS): string {
  const lines = csv.trimEnd().split("\n");
  return [lines[0], ...lines.slice(1).slice(-max)].join("\n") + "\n";
}

export class HostedStudies {
  private known = load();
  private done = new Map<string, Run>();
  /** A strategy's report after a new run. */
  onReport: (path: string, report: GlotReport) => void = () => undefined;

  constructor(
    private readonly runner: Runner,
    private readonly errorText: (e: unknown) => string,
    private readonly now: () => number = Date.now,
  ) {}

  get(path: string): HostedStudy | undefined {
    return Object.hasOwn(this.known, path) ? this.known[path] : undefined;
  }

  set(path: string, study: HostedStudy): void {
    this.known[path] = study;
    this.done.delete(path);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.known));
    } catch {
      // storage unavailable: the study lasts for this page only
    }
  }

  /** The next draw runs the script again, whatever the time since the last run. */
  rerun(path: string): void {
    this.done.delete(path);
  }

  /** Draws one study: adds it to `drawn` and fills in its row. */
  async draw(row: StudyRow, drawn: StudyDrawing[], data: ChartBars): Promise<void> {
    row.title = this.get(row.path)!.title;
    if (row.hidden) return;
    try {
      const { study, error } = await this.study(row.path, data);
      drawn.push(study);
      row.error = error;
      row.series = studySeriesNames(drawn, drawn.length - 1);
    } catch (e) {
      row.error = this.errorText(e);
    }
  }

  /** Runs the script on these bars, or lines the last result up with them while it is recent. */
  async study(
    path: string,
    data: ChartBars,
  ): Promise<{ study: StudyDrawing; error: string | null }> {
    const s = this.get(path)!;
    const last = data.bars.at(-1)?.time ?? 0;
    let d = this.done.get(path);
    const old = d && last !== d.last && this.now() - d.at >= HOSTED_EVERY_MS;
    if (!d || d.key !== data.key || old) d = this.start(path, s, data, last);
    const run = await d.result;
    return { study: align(s.title, run, d.times, data.bars), error: runError(run) };
  }

  private start(path: string, s: HostedStudy, data: ChartBars, last: number): Run {
    const body = {
      symbol: data.symbol,
      bars_csv: lastBars(data.csv),
      inputs: s.inputs,
      profile: s.profile,
    };
    const result = this.runner(s.id, body).then(({ run }) => {
      if (run.report) this.onReport(path, run.report);
      return run;
    });
    const times = data.bars.slice(-HOSTED_BARS).map((b) => b.time);
    const d: Run = { key: data.key, last, at: this.now(), times, result };
    this.done.set(path, d);
    return d;
  }
}

const runError = (r: HostedRun) =>
  r.error ? t("library.runError", { code: r.error.code, bar: r.error.bar }) : null;

/** The result drawn over the chart's current bars, which may have moved on since the run. */
function align(title: string, run: HostedRun, times: number[], bars: ChartBars["bars"]) {
  const index = new Map(times.map((time, i) => [time, i]));
  const from = bars.map((b) => index.get(b.time));
  const pick = <T>(list: (T | null)[] | undefined): (T | null)[] =>
    from.map((i) => (i === undefined ? null : (list?.[i] ?? null)));
  const plots: RecordedPlot[] = run.plots.map((p) => ({
    ...p,
    values: pick(p.values).map((v) => (typeof v === "number" ? v : null)),
    colors: pick(p.colors),
  }));
  const none = { labels: [], lines: [], boxes: [], tables: [] };
  const sent = times.map((time) => ({ time }));
  const shift = from.findIndex((i) => i !== undefined);
  const objects = chartObjects({ ...none, ...run.drawings }, sent);
  return {
    title,
    drawn: drawing(plots, bars, run.overlay),
    objects: shiftObjects(objects, shift < 0 ? 0 : shift - from[shift]!),
  };
}

/** Moves drawing objects by `by` bars: the run may have started later than the chart's first bar. */
export function shiftObjects(o: ChartObjects, by: number): ChartObjects {
  if (by === 0) return o;
  return {
    ...o,
    labels: o.labels.map((l) => ({ ...l, x: l.x + by })),
    lines: o.lines.map((l) => ({ ...l, x1: l.x1 + by, x2: l.x2 + by })),
    boxes: o.boxes.map((b) => ({ ...b, left: b.left + by, right: b.right + by })),
    polylines: o.polylines?.map((p) => ({
      ...p,
      points: p.points.map((pt) => ({ ...pt, x: pt.x + by })),
    })),
  };
}
