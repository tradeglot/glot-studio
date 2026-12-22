// Zips dist/lens for "Load unpacked" or the Chrome Web Store, after checking what is inside:
//   pnpm --filter @glot-studio/extension build && pnpm --filter @glot-studio/extension run package
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const dir = here("../dist/lens");
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const fail = (why) => {
  console.error(`package: ${why}`);
  process.exit(1);
};

const manifest = json(join(dir, "manifest.json"));
if (manifest.version !== json(here("../package.json")).version)
  fail("manifest.json and package.json have different versions");

const lock = json(here("../../../engine/engine.lock.json"));
const engine = createHash("sha256")
  .update(readFileSync(join(dir, "engine/glot_wasm.wasm")))
  .digest("hex");
if (engine !== lock.sha256) fail("the engine is not the one pinned in engine/engine.lock.json");

// Chrome's store refuses code from elsewhere; every script must be a file of the package.
const files = readdirSync(dir, { recursive: true }).map(String);
for (const f of files.filter((f) => /\.(js|html)$/.test(f))) {
  const text = readFileSync(join(dir, f), "utf8");
  if (/<script[^>]+src="https?:|importScripts\(\s*["']https?:|import\(\s*["']https?:/.test(text))
    fail(`${f} loads code from another address`);
}

const zip = here(`../dist/tradeglot-lens-${manifest.version}.zip`);
rmSync(zip, { force: true });
execFileSync("zip", ["-q", "-X", "-r", zip, "."], { cwd: dir });
console.log(`${zip} (${(statSync(zip).size / 1024 / 1024).toFixed(1)} MB)`);
