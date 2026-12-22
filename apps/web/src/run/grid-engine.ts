// Runs the chart's indicators on the grid's other timeframes, in an engine worker of its own:
// the first engine keeps the run the debugger steps through, and the main chart never waits.
// Started on first use; one run at a time.
import type { Bar } from "@glot-studio/chart";
import type { EngineClient } from "@glot-studio/engine-client";
import { startEngine } from "../engine";
import type { Workspace } from "../workspace/workspace";
import { drawing } from "./drawing";
import { barsCsv } from "./grid-data";
import { chartObjects } from "./objects";
import { RunSession } from "./session";
import { studyTitle, type StudyDrawing } from "./studies";

export interface GridRun {
  /** Engine-side name of the bars, one per cell. */
  file: string;
  symbol: string;
  bars: Bar[];
  /** Glot files to run, in drawing order. */
  studies: string[];
  /** The price file on the main chart: not another symbol's data here. */
  source: string;
}

export class GridEngine {
  private started: Promise<{ client: EngineClient; session: RunSession }> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  /** What this engine already has, so only changed files are sent. */
  private sent = new Map<string, string>();

  constructor(private readonly ws: Workspace) {}

  /** The drawings of each study; a file that does not run on these bars is left out. */
  run(job: GridRun, wanted: () => boolean): Promise<StudyDrawing[] | null> {
    const next = this.queue.then(() => (wanted() ? this.runNow(job) : null));
    this.queue = next.catch(() => undefined);
    return next;
  }

  private start(): Promise<{ client: EngineClient; session: RunSession }> {
    this.started ??= startEngine().then(async ({ client }) => {
      await client.openWorkspace(this.ws.root);
      return { client, session: new RunSession(client) };
    });
    return this.started;
  }

  private async sync(client: EngineClient): Promise<void> {
    const changes = [...this.ws.files]
      .filter(([path, content]) => this.sent.get(path) !== content)
      .map(([path, content]) => ({ path, content }));
    const gone = [...this.sent.keys()].filter((p) => !this.ws.files.has(p));
    if (!changes.length && !gone.length) return;
    await client.filesChanged([
      ...changes,
      ...gone.map((path) => ({ path, deleted: true as const })),
    ]);
    for (const c of changes) this.sent.set(c.path, c.content);
    for (const p of gone) this.sent.delete(p);
  }

  private async runNow(job: GridRun): Promise<StudyDrawing[]> {
    const { client, session } = await this.start();
    await this.sync(client);
    await session.putData(job.file, barsCsv(job.bars));
    const others = [...this.ws.files.keys()].filter((f) => f.endsWith(".csv") && f !== job.source);
    const out: StudyDrawing[] = [];
    for (const path of job.studies) {
      const source = this.ws.files.get(path);
      if (source === undefined) continue;
      try {
        const rec = await session.record(path, job.file, job.symbol, others);
        out.push({
          title: studyTitle(path, source),
          drawn: drawing(rec.plots, job.bars, /overlay\s*=\s*true/.test(source)),
          // A program's table would cover most of a small chart.
          objects: { ...chartObjects(rec.drawings, job.bars), tables: [] },
        });
      } catch {
        // The main chart's row shows why the file does not run.
      }
    }
    return out;
  }
}
