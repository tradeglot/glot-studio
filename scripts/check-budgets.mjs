// G4 size budgets on a built Studio:
// the JavaScript the first page load fetches, and the engine WASM when it is in the build.
// Usage: node scripts/check-budgets.mjs [apps/web/dist]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const dist = process.argv[2] ?? "apps/web/dist";
const MB = 1024 * 1024;
const BUDGETS = {
  /** Entry script and its static imports (Monaco is most of it). */
  initialJs: 1.5 * MB,
  /** Design §7: engine WASM lazy-loaded, at most 8 MB compressed. */
  engineWasm: 8 * MB,
};

const gz = (path) => gzipSync(readFileSync(path), { level: 9 }).length;
const html = readFileSync(join(dist, "index.html"), "utf8");
const entries = [
  ...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="\/(assets\/[^"]+\.js)"/g),
].map((m) => m[1]);
const seen = new Set();
const visit = (rel) => {
  if (seen.has(rel)) return;
  seen.add(rel);
  const code = readFileSync(join(dist, rel), "utf8");
  // Static imports only: `import ... from "./x.js"`; dynamic import() chunks load later.
  for (const m of code.matchAll(
    /(?:^|[;\n}])\s*import\s*(?:[\w*{}\s,$]+from\s*)?["'](\.\/[^"']+\.js)["']/g,
  )) {
    visit(join("assets", m[1].slice(2)));
  }
};
entries.forEach(visit);
const initial = [...seen].reduce((n, rel) => n + gz(join(dist, rel)), 0);

const wasm = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (name.endsWith(".wasm")) wasm.push(p);
  }
};
walk(dist);

const rows = [["initial JavaScript (gzip)", initial, BUDGETS.initialJs]];
for (const p of wasm) rows.push([`${p.slice(dist.length + 1)} (gzip)`, gz(p), BUDGETS.engineWasm]);
let failed = 0;
for (const [name, size, budget] of rows) {
  const ok = size <= budget;
  if (!ok) failed++;
  const fmt = (n) => `${(n / MB).toLocaleString("en-US", { maximumFractionDigits: 2 })} MB`;
  console.log(`${ok ? "ok  " : "OVER"} ${name}: ${fmt(size)} of ${fmt(budget)}`);
}
if (wasm.length === 0)
  console.log("note: no engine WASM in this build (mock engine); its budget was not checked");
process.exit(failed ? 1 : 0);
