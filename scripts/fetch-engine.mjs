#!/usr/bin/env node
// Downloads the closed Glot engine (WebAssembly) pinned in engine/engine.lock.json into
// apps/web/public/engine/, after the user accepts the engine license, and checks its SHA-256.
// The engine is a separate download under its own license: this repository holds no engine
// code or binaries.
// Usage: node scripts/fetch-engine.mjs [--accept-license] [--from FILE]
//   --accept-license  accept engine/ENGINE-LICENSE.md without the prompt (CI, scripts)
//   --from FILE       use a local copy instead of downloading (still checked)
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const lock = JSON.parse(readFileSync(join(root, "engine/engine.lock.json"), "utf8"));
const target = join(root, "apps/web/public/engine", lock.file);
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function accepted() {
  if (flag("--accept-license")) return true;
  console.log(`The Glot engine ${lock.version} is closed software under its own license:`);
  console.log(`  ${join(root, lock.license)}`);
  if (!process.stdin.isTTY) {
    console.error("Read it, then run again with --accept-license.");
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question("Do you accept the engine license? (yes/no) ");
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}

async function main() {
  if (existsSync(target) && sha256(readFileSync(target)) === lock.sha256) {
    console.log(`engine ${lock.version} already in place: ${target}`);
    return;
  }
  if (!(await accepted())) {
    console.error(
      "Engine not downloaded. The Studio still runs with the mock engine (?engine=mock).",
    );
    process.exit(1);
  }
  const from = option("--from");
  let bytes;
  if (from) bytes = readFileSync(from);
  else {
    const res = await fetch(lock.url);
    if (!res.ok) throw new Error(`download failed: HTTP ${res.status} ${lock.url}`);
    bytes = Buffer.from(await res.arrayBuffer());
  }
  const got = sha256(bytes);
  if (got !== lock.sha256) throw new Error(`SHA-256 mismatch: expected ${lock.sha256}, got ${got}`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes);
  console.log(`engine ${lock.version} (${lock.build}) checked and saved to ${target}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
