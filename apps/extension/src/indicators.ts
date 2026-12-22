// The sample indicators that come with Lens (from tradeglot/glot-examples, MIT) and one recorded
// run of a Glot program over the bars on the chart.
import type { Bar } from "@glot-studio/chart";
import { barsToCsv, type FeedBar } from "@glot-studio/data-feed";
import type { CheckDiagnostic, EngineClient } from "@glot-studio/engine-client";
import {
  RunSession,
  chartObjects,
  drawing,
  studyTitle,
  type RecordedPlot,
  type StudyDrawing,
} from "@glot-studio/run";
import type { SavedIndicator } from "./storage";

const files = import.meta.glob<string>("./indicators/*.glot", {
  eager: true,
  query: "?raw",
  import: "default",
});

export interface Sample {
  id: string;
  title: string;
  /** The first line of its description. */
  about: string;
  source: string;
}

export const SAMPLES: readonly Sample[] = Object.entries(files).map(([path, source]) => ({
  id: path.replace(/^.*\//, "").replace(/\.glot$/, ""),
  title: studyTitle(path, source),
  about: /^\/\/\/ (.+)$/m.exec(source)?.[1] ?? "",
  source,
}));

/** The code an entry runs, or null for a sample this version no longer has. */
export function codeOf(i: SavedIndicator): string | null {
  return i.sample ? (SAMPLES.find((s) => s.id === i.id)?.source ?? null) : i.source;
}

export function toBar(b: FeedBar): Bar {
  return {
    time: b.time,
    open: Number(b.open),
    high: Number(b.high),
    low: Number(b.low),
    close: Number(b.close),
    volume: Number(b.volume),
  };
}

export interface IndicatorRun {
  plots: RecordedPlot[];
  study: StudyDrawing;
  /** A runtime error that stopped the program early. */
  error: string | null;
}

const DATA = "lens/bars.csv";
const PROGRAM = "lens/program.glot";

/** Runs one program at a time in one engine; callers wait their turn. */
export class Runner {
  private readonly session: RunSession;
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(private readonly engine: EngineClient) {
    this.session = new RunSession(engine);
  }

  static async open(engine: EngineClient): Promise<Runner> {
    await engine.start({ name: "tradeglot-lens", version: chrome.runtime.getManifest().version });
    await engine.openWorkspace("/lens");
    return new Runner(engine);
  }

  run(source: string, symbol: string, bars: readonly FeedBar[]): Promise<IndicatorRun> {
    return this.turn(async () => {
      await this.engine.filesChanged([
        { path: PROGRAM, content: source },
        { path: DATA, content: barsToCsv([...bars]) },
      ]);
      const rec = await this.session.record(PROGRAM, DATA, symbol);
      const chartBars = bars.map(toBar);
      return {
        plots: rec.plots,
        error: rec.error,
        study: {
          title: studyTitle(PROGRAM, source),
          drawn: drawing(rec.plots, chartBars, /overlay\s*=\s*true/.test(source)),
          // A program's table would cover most of a chart this small.
          objects: { ...chartObjects(rec.drawings, chartBars), tables: [] },
        },
      };
    });
  }

  /** Errors that stop the program from running. */
  check(source: string): Promise<CheckDiagnostic[]> {
    return this.turn(async () => {
      await this.engine.filesChanged([{ path: PROGRAM, content: source }]);
      const { diagnostics } = await this.engine.check([PROGRAM]);
      return diagnostics.filter((d) => d.severity === "error");
    });
  }

  private turn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work);
    this.queue = next.catch(() => undefined);
    return next;
  }
}
