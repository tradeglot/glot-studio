// The samples against the real engine; skipped without its file (it is never in this repository):
//   GLOT_ENGINE_WASM=path/to/glot_wasm.wasm pnpm --filter @glot-studio/extension test
import { readFileSync } from "node:fs";
import type { FeedBar } from "@glot-studio/data-feed";
import { EngineClient, InProcessTransport, createWasmEngine } from "@glot-studio/engine-client";
import { beforeAll, describe, expect, it } from "vitest";
import { signalPlots } from "../src/alerts";
import { Runner, SAMPLES } from "../src/indicators";

const file = process.env.GLOT_ENGINE_WASM;
const bars: FeedBar[] = Array.from({ length: 500 }, (_, i) => {
  const p = (k: number) => 100 + Math.sin(k / 9) * 6 + (k % 7) * 0.2;
  const [o, c] = [p(i - 1), p(i)];
  const s = (x: number) => x.toFixed(2);
  return {
    time: 1_797_000_000_000 + i * 3_600_000,
    open: s(o),
    high: s(Math.max(o, c) + 0.3),
    low: s(Math.min(o, c) - 0.3),
    close: s(c),
    volume: "10",
  };
});

describe.skipIf(!file)("samples on the real engine", () => {
  let runner: Runner;
  beforeAll(async () => {
    (globalThis as any).chrome = { runtime: { getManifest: () => ({ version: "test" }) } };
    const engine = await createWasmEngine(readFileSync(file!));
    runner = await Runner.open(new EngineClient(new InProcessTransport(engine), "user"));
  });

  it.each(SAMPLES.map((s) => [s.id, s] as const))("%s runs and draws", async (_id, s) => {
    expect(await runner.check(s.source)).toEqual([]);
    const r = await runner.run(s.source, "BTC/USDT", bars);
    expect(r.error).toBeNull();
    expect(r.study.drawn.series.length).toBeGreaterThan(0);
    expect(r.plots.some((p) => p.values.at(-1) !== null)).toBe(true);
  });

  it("names the signals the alerts tab promises", async () => {
    for (const id of ["ema-cross", "rsi", "supertrend"]) {
      const r = await runner.run(SAMPLES.find((s) => s.id === id)!.source, "BTC/USDT", bars);
      const signals = signalPlots(r.plots);
      expect(signals.length, id).toBeGreaterThan(0);
      expect(
        signals.some((p) => p.values.includes(1)),
        id,
      ).toBe(true);
    }
  });

  it("reports a mistake with its line", async () => {
    const [d] = await runner.check('glot 0.3\n\nindicator "x"\n\nplot(ta.nope(close, 3), "x")\n');
    expect(d?.range.startLine).toBe(5);
  });
});

it("has the samples", () => expect(SAMPLES.map((s) => s.id)).toContain("ema-cross"));
