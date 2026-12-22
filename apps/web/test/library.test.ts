import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountError, errorText, type HostedRun, type RunRequest } from "../src/library/api";
import { linkedScript } from "../src/library/parts";
import {
  HOSTED_EVERY_MS,
  HostedStudies,
  hostedPath,
  isHosted,
  lastBars,
  shiftObjects,
} from "../src/run/hosted";

const MIN = 60_000;
const bar = (i: number) => ({ time: i * MIN, open: 1, high: 2, low: 1, close: 2 });
const bars = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => bar(from + i));
const csvOf = (list: { time: number }[]) =>
  ["time,open,high,low,close,volume", ...list.map((b) => `${b.time},1,2,1,2,0`)].join("\n") + "\n";
const chartBars = (from: number, to: number, key = "BTC M1") => ({
  key,
  symbol: "TG:CR:BTCUSDT",
  csv: csvOf(bars(from, to)),
  bars: bars(from, to),
});

function run(times: number[], more: Partial<HostedRun> = {}): HostedRun {
  return {
    ok: true,
    kind: "indicator",
    title: "Hidden",
    overlay: true,
    bars: times.length,
    plots: [{ name: "line", kind: "line", values: times.map((_, i) => 1 + i / 100) }],
    drawings: { labels: [{ x: 0, y: 1, text: "first" }] },
    ...more,
  };
}

const path = hostedPath({ owner: "ann", slug: "hidden" });
const study = { id: "abc12345", title: "Hidden", kind: "indicator", inputs: { n: 5 }, profile: {} };

function setup(answer?: (body: RunRequest) => Promise<{ run: HostedRun }>) {
  let now = 0;
  const calls: RunRequest[] = [];
  const hosted = new HostedStudies(
    (_, body) => {
      calls.push(body);
      const rows = body.bars_csv.trimEnd().split("\n").slice(1);
      return answer ? answer(body) : Promise.resolve({ run: run(rows.map(() => 0)) });
    },
    (e) => (e instanceof Error ? e.message : String(e)),
    () => now,
  );
  hosted.set(path, study);
  return { hosted, calls, wait: (ms: number) => (now += ms) };
}

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("shared studies", () => {
  it("have a pseudo path no project file can have, and are remembered", () => {
    expect(path).toBe("library:ann/hidden");
    expect(isHosted(path)).toBe(true);
    expect(isHosted("src/a.glot")).toBe(false);
    setup();
    expect(new HostedStudies(vi.fn(), String).get(path)).toEqual(study);
    expect(new HostedStudies(vi.fn(), String).get("toString")).toBeUndefined();
  });

  it("send the inputs and at most the latest bars", async () => {
    const { hosted, calls } = setup();
    await hosted.study(path, chartBars(0, 6000));
    expect(calls[0]).toMatchObject({ symbol: "TG:CR:BTCUSDT", inputs: { n: 5 } });
    const rows = calls[0]!.bars_csv.trimEnd().split("\n");
    expect(rows).toHaveLength(5001);
    expect(rows[1]).toMatch(/^60000000,/);
    expect(lastBars("h\na\nb\nc\n", 2)).toBe("h\nb\nc\n");
  });

  it("line results and drawings up with the chart when older bars were not sent", async () => {
    const { hosted } = setup();
    const { study: s } = await hosted.study(path, chartBars(0, 6000));
    const values = s.drawn.series[0]!.values;
    expect(values).toHaveLength(6000);
    expect(values[999]).toBeNull();
    expect(values[1000]).toBe(1);
    expect(s.objects.labels[0]!.x).toBe(1000);
  });

  it("run again on new live bars only after the wait, and follow the chart meanwhile", async () => {
    const { hosted, calls, wait } = setup();
    await hosted.study(path, chartBars(0, 100));
    wait(MIN);
    const { study: s } = await hosted.study(path, chartBars(1, 101));
    expect(calls).toHaveLength(1);
    const values = s.drawn.series[0]!.values;
    expect(values[0]).toBe(1.01);
    expect(values.at(-1)).toBeNull();
    expect(s.objects.labels[0]!.x).toBe(-1);
    wait(HOSTED_EVERY_MS);
    await hosted.study(path, chartBars(1, 101));
    expect(calls).toHaveLength(2);
  });

  it("run at once on other data, and when set again", async () => {
    const { hosted, calls } = setup();
    await hosted.study(path, chartBars(0, 100));
    await hosted.study(path, chartBars(0, 100, "ETH M1"));
    hosted.set(path, study);
    await hosted.study(path, chartBars(0, 100, "ETH M1"));
    expect(calls).toHaveLength(3);
  });

  it("share one run between redraws, and keep a failure", async () => {
    const { hosted, calls } = setup(() => Promise.reject(new Error("no runs left")));
    const row = () => ({ path, hidden: false, live: false, title: "", series: [], error: null });
    const [a, b] = [row(), row()];
    await Promise.all([a, b].map((r) => hosted.draw(r, [], chartBars(0, 10))));
    const c = row();
    await hosted.draw(c, [], chartBars(0, 10));
    expect(calls).toHaveLength(1);
    expect([a.error, c.error, c.title]).toEqual(["no runs left", "no runs left", "Hidden"]);
  });

  it("do not run while hidden", async () => {
    const { hosted, calls } = setup();
    const row = { path, hidden: true, live: false, title: "", series: [] };
    await hosted.draw(row, [], chartBars(0, 10));
    expect(calls).toHaveLength(0);
  });

  it("report a runtime error and hand over a strategy's report", async () => {
    const report = { schema: "glot-report/1.0" } as never;
    const error = { bar: 7, code: "GLT-E0701" };
    const { hosted } = setup(() => Promise.resolve({ run: run([0], { report, error }) }));
    const got = vi.fn();
    hosted.onReport = got;
    const r = await hosted.study(path, chartBars(0, 10));
    expect(r.error).toContain("GLT-E0701");
    expect(got).toHaveBeenCalledWith(path, report);
  });
});

describe("shiftObjects", () => {
  it("moves every kind of drawing", () => {
    const o = shiftObjects(
      {
        labels: [{ x: 1 }],
        lines: [{ x1: 1, x2: 2 }],
        boxes: [{ left: 1, right: 2 }],
        polylines: [{ points: [{ x: 1, y: 5 }] }],
        tables: [],
      } as never,
      10,
    );
    expect(o).toMatchObject({
      labels: [{ x: 11 }],
      lines: [{ x1: 11, x2: 12 }],
      boxes: [{ left: 11, right: 12 }],
      polylines: [{ points: [{ x: 11, y: 5 }] }],
    });
  });
});

describe("links and messages", () => {
  it("reads only well-formed script links", () => {
    expect(linkedScript("?engine=mock&script=ann/ema-cross")).toEqual({
      owner: "ann",
      slug: "ema-cross",
    });
    for (const bad of ["", "?script=ann", "?script=../me", "?script=ann/a/source"])
      expect(linkedScript(bad)).toBeNull();
  });

  it("explains refusals", () => {
    expect(errorText(new AccountError("GLT-E1010", 409, { original: "ann/ema" }))).toContain(
      "ann/ema",
    );
    const diagnostics = [{ code: "GLT-E0001", message: "expected a name" }];
    expect(errorText(new AccountError("does_not_compile", 422, { diagnostics }))).toContain(
      "GLT-E0001: expected a name",
    );
    expect(errorText(new AccountError("http_500", 500))).toBe(errorText(new Error("x")));
  });
});
