// Mock `test/list` and `test/run`: test blocks found by their `test "name"` line. A test fails
// when its body has `expect(false` and errors when it has `fail_now(`; others pass.

const TEST = /^\s*test\s+"([^"]+)"/;

interface Block {
  name: string;
  line: number;
  body: string[];
}

function blocks(source: string): Block[] {
  const out: Block[] = [];
  source.split("\n").forEach((text, i) => {
    const m = TEST.exec(text);
    if (m) out.push({ name: m[1]!, line: i + 1, body: [] });
    else out.at(-1)?.body.push(text);
  });
  return out;
}

export function mockTestList(entry: string, source: string) {
  return { entry, tests: blocks(source).map(({ name, line }) => ({ name, line })) };
}

export function mockTestRun(entry: string, source: string, name?: string) {
  const all = blocks(source).filter((b) => !name || b.name === name);
  if (name && all.length === 0)
    throw { code: -32602, message: `no test named \`${name}\` in ${entry}` };
  const tests = all.map((b) => {
    const at = (re: RegExp) => b.body.findIndex((l) => re.test(l));
    const f = at(/expect\(false/);
    const e = at(/fail_now\(/);
    const failure = (k: number, message: string) => ({ line: b.line + 1 + k, message });
    return {
      name: b.name,
      line: b.line,
      status: e >= 0 ? "error" : f >= 0 ? "fail" : "pass",
      failures: f >= 0 ? [failure(f, "expected true")] : [],
      error: e >= 0 ? failure(e, "fail_now was called") : null,
    };
  });
  const passed = tests.filter((t) => t.status === "pass").length;
  return { entry, tests, passed, failed: tests.length - passed };
}

/** Mock `profile/run`: steps per line from the line's length, the same on every bar. */
export function mockProfile(source: string, times: number[]) {
  const lines = source
    .split("\n")
    .map((text, i) => ({
      line: i + 1,
      cost: text.trim() && !text.trim().startsWith("//") ? text.length : 0,
    }))
    .filter((l) => l.cost > 0 && l.line > 1);
  const perLine = lines.reduce((a, l) => a + l.cost, 0);
  const perBar = times.map((_, i) => perLine + (i % 10 === 0 ? 50 : 0));
  const total = perBar.reduce((a, b) => a + b, 0);
  const sorted = [...perBar].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.round((q / 100) * (sorted.length - 1))] ?? 0;
  const max = sorted.at(-1) ?? 0;
  const pct = (n: number) => Math.round((n / Math.max(1, total)) * 1e4) / 100;
  return {
    bars: times.length,
    steps: {
      total,
      perBarP50: at(50),
      perBarP95: at(95),
      perBarMax: max,
      maxBar: 0,
      maxBarTime: times[0] ?? null,
    },
    limit: {
      stepsPerBar: 10_000_000,
      level: "local",
      usedPct: Math.round((max / 1e7) * 1e4) / 100,
    },
    perBar,
    lines: lines
      .map((l) => ({ line: l.line, steps: l.cost * times.length, pct: pct(l.cost * times.length) }))
      .sort((a, b) => b.steps - a.steps)
      .slice(0, 50),
    functions: [],
    error: null,
    note: "Steps are counted evaluations: the same on every machine. Time and memory are not measured, so results stay deterministic.",
  };
}
