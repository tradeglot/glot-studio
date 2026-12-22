import type { Page, Route } from "@playwright/test";

// A small script library in memory, answering the Studio's `/api/scripts*` calls.
export const OPEN_SOURCE = `// SPDX-License-Identifier: MPL-2.0
// Shared on TradeGlot by ann

glot 0.3
indicator "EMA ribbon" { overlay = true }
plot(ta.ema(close, 20), "ema")`;

export interface Library {
  signedIn: boolean;
  runs: { inputs: object; profile: object; bars_csv: string }[];
  published: Record<string, unknown>[];
}

const DAY = Date.UTC(2026, 11, 20);
type Card = ReturnType<typeof card>;
const card = (owner: string, slug: string, title: string, kind: string, visibility: string) => ({
  id: `${owner}-${slug}-id`,
  owner,
  slug,
  title,
  description: `${title}: what it shows and how to read it.`,
  tags: ["trend"],
  kind,
  visibility,
  license: visibility === "open" ? "MPL-2.0" : "LicenseRef-AllRightsReserved",
  version: 1,
  uses: 1234,
  status: "active",
  statusReason: null,
  forkedFrom: null,
  updatedAt: DAY,
});

const money = (amount: string) => ({ amount, currency: "USD" });
const segment = (from: number, to: number) => ({
  from,
  to,
  trades: 12,
  netProfit: money("-41.20"),
  grossProfit: money("310.00"),
  grossLoss: money("351.20"),
  profitFactor: 0.88,
  winRate: 0.42,
  expectancyMoney: money("-3.43"),
  maxDrawdown: money("120.00"),
  maxDrawdownPct: 1.2,
  sharpe: null,
  sortino: null,
  longestLosingStreak: 3,
  avgHoldingBars: 9,
});

function strategyReport(times: number[]) {
  const [from, to] = [times[0]!, times.at(-1)!];
  const mid = times[Math.floor(times.length * 0.7)]!;
  return {
    schema: "glot-report/1.0",
    runContract: {
      packageHash: "sha256:x",
      compilerVersion: "0",
      inputsHash: "sha256:x",
      datasetHash: "sha256:x",
      seed: 1,
    },
    program: {
      name: "Quiet cross",
      kind: "strategy",
      fill: "pine",
      account: "netting",
      inputs: {},
    },
    data: { dataset: "chart", symbol: "X", timeframe: "1h", from, to, license: "unknown" },
    costs: { included: true, commission: "0.1%", spread: "0.02", slippage: "0.01", swap: "none" },
    split: { mode: "tail", inSamplePct: 70, outOfSamplePct: 30, gapBars: 0 },
    trials: 1,
    segments: {
      inSample: segment(from, mid),
      outOfSample: segment(mid, to),
      full: segment(from, to),
    },
    warnings: [],
    trades: [],
    listable: false,
    listableMissing: [],
    generatedBy: { engineVersion: "0", at: 0 },
  };
}

/** A made-up result: a line two units above each close. */
function run(csv: string, s: Card) {
  const rows = csv
    .trim()
    .split("\n")
    .slice(1)
    .map((r) => r.split(","));
  return {
    ok: true,
    kind: s.kind,
    title: s.title,
    overlay: true,
    bars: rows.length,
    plots: [{ name: "trend", kind: "line", values: rows.map((r) => Number(r[4]) + 2) }],
    drawings: { labels: [], lines: [], boxes: [], polylines: [], tables: [] },
    ...(s.kind === "strategy" ? { report: strategyReport(rows.map((r) => Number(r[0]))) } : {}),
  };
}

export async function fakeLibrary(page: Page): Promise<Library> {
  const lib: Library = { signedIn: true, runs: [], published: [] };
  let name: string | null = null;
  let invites: object[] = [];
  const scripts = [
    card("ann", "ema-ribbon", "EMA ribbon", "indicator", "open"),
    card("bob", "quiet-trend", "Quiet trend", "indicator", "protected"),
    card("bob", "quiet-cross", "Quiet cross", "strategy", "protected"),
  ];
  const inputs = [
    { name: "length", type: "int", default: 20, min: 1, max: 200 },
    { name: "mode", type: "string", default: "ema", choices: ["ema", "sma"] },
    { name: "fill", type: "bool", default: true },
  ];
  await page.route("**/api/scripts**", async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice("/api/scripts".length);
    const method = req.method();
    const body = (method === "GET" ? {} : (req.postDataJSON() ?? {})) as Record<string, never>;
    const json = (value: object, status = 200) => route.fulfill({ status, json: value });
    if (method !== "GET" && !lib.signedIn) return json({ error: "signed_out" }, 401);
    if (path === "" && method === "GET") {
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const kind = url.searchParams.get("kind");
      const found = scripts.filter(
        (s) => s.title.toLowerCase().includes(q) && (!kind || s.kind === kind),
      );
      return json({ scripts: found.filter((s) => s.visibility !== "invite-only"), more: false });
    }
    if (path === "/username") {
      if (method === "PUT") name = body.name!;
      return json({ name });
    }
    if (path === "/mine")
      return json({ name, own: scripts.filter((s) => s.owner === name), shared: [] });
    if (path === "" && method === "POST") {
      lib.published.push(body);
      const s = card(name!, "ema-cross", body.title!, "indicator", body.visibility!);
      scripts.push(s);
      return json({ script: s }, 201);
    }
    const act = /^\/i\/([\w-]+)\/(\w+)/.exec(path);
    if (act) {
      const s = scripts.find((x) => x.id === act[1])!;
      if (act[2] === "run") {
        lib.runs.push(body as never);
        return json({ version: 1, run: run(body.bars_csv!, s) });
      }
      if (act[2] === "invites") {
        if (method === "DELETE") invites = [];
        if (method === "POST")
          invites = [{ id: "i1", who: body.who, createdAt: DAY, expiresAt: null, lastRunAt: null }];
        return json({ invites, max: 1000 });
      }
      return json({ ok: true });
    }
    const [, owner, slug, source] = path.split("/");
    const s = scripts.find((x) => x.owner === owner && x.slug === slug);
    if (!s) return json({ error: "not_found" }, 404);
    if (source) {
      const fork = url.searchParams.get("fork") === "1";
      const origin = "// Forked from ann/ema-ribbon version 1 on TradeGlot\n";
      return json({ source: (fork ? origin : "") + OPEN_SOURCE, license: s.license });
    }
    const { visibility, license } = s;
    const versions = [{ version: 1, visibility, license, notes: "", publishedAt: DAY }];
    return json({ script: { ...s, mine: owner === name, inputs, overlay: true, versions } });
  });
  return lib;
}
