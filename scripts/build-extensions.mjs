#!/usr/bin/env node
// Builds the Studio's extension registry from extensions/<id>/: checks each glot-extension.toml
// (the Studio's own checks plus the files it names), copies the files to
// apps/web/public/extensions/<id>/<version>/ and writes index.json with a SHA-256 per file.
// `--check` fails when the committed output differs (CI).
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "smol-toml";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "extensions");
const out = join(root, "apps/web/public/extensions");
const check = process.argv.includes("--check");
const ID = /^[a-z0-9][a-z0-9-]{1,38}\.[a-z0-9][a-z0-9-]{1,63}$/;
const MAX_FILE = 512 * 1024;

const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const files = (dir) =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : [p];
  });

function manifestErrors(m, dir) {
  const e = [];
  const x = m.extension ?? {};
  if (!ID.test(x.id ?? "")) e.push("bad id");
  if (x.id !== dir) e.push(`folder must be named ${x.id}`);
  if (!x.id?.startsWith(`${x.publisher}.`)) e.push("id must start with the publisher");
  if (!/^\^1\.0$/.test(x.api ?? "")) e.push("api must be ^1.0");
  for (const k of ["name", "version", "description", "license"]) if (!x[k]) e.push(`missing ${k}`);
  const c = m.contributes ?? {};
  const code = ["panels", "commands", "chartOverlays", "reportSections"].some((k) => c[k]?.length);
  if (code !== Boolean(x.main))
    e.push(code ? "code contributions need main" : "main without code contributions");
  if (c.chartOverlays?.length && !m.permissions?.chart?.overlay)
    e.push("chart overlays need chart.overlay");
  for (const t of c.themes ?? [])
    if (!existsSync(join(src, dir, t.path))) e.push(`missing ${t.path}`);
  if (x.main && !existsSync(join(src, dir, x.main))) e.push(`missing ${x.main}`);
  return e;
}

const revoked = new Set(JSON.parse(readFileSync(join(src, "revoked.json"), "utf8")));
const index = { version: 1, extensions: [] };
const wanted = new Map();
let failed = false;
for (const dir of readdirSync(src).sort()) {
  const toml = join(src, dir, "glot-extension.toml");
  if (!existsSync(toml)) continue;
  const m = parse(readFileSync(toml, "utf8"));
  const errors = manifestErrors(m, dir);
  if (errors.length) {
    console.error(`${dir}: ${errors.join("; ")}`);
    failed = true;
    continue;
  }
  const base = `${m.extension.id}/${m.extension.version}/`;
  const hashes = {};
  for (const f of files(join(src, dir))) {
    const rel = relative(join(src, dir), f).split("\\").join("/");
    if (rel === "glot-extension.toml") continue;
    const buf = readFileSync(f);
    if (buf.length > MAX_FILE) {
      console.error(`${dir}: ${rel} is larger than 512 KB`);
      failed = true;
    }
    hashes[rel] = sha(buf);
    wanted.set(base + rel, buf);
  }
  index.extensions.push({
    manifest: m,
    base: `/extensions/${base}`,
    files: hashes,
    ...(revoked.has(m.extension.id) ? { revoked: true } : {}),
  });
}
if (failed) process.exit(1);
wanted.set("index.json", Buffer.from(`${JSON.stringify(index, null, 2)}\n`));

if (check) {
  const have = existsSync(out) ? files(out).map((f) => relative(out, f).split("\\").join("/")) : [];
  const stale =
    have.length !== wanted.size ||
    [...wanted].some(
      ([p, buf]) => !existsSync(join(out, p)) || !readFileSync(join(out, p)).equals(buf),
    );
  if (stale) {
    console.error("apps/web/public/extensions is stale: run node scripts/build-extensions.mjs");
    process.exit(1);
  }
  console.log(`extensions: ${index.extensions.length} up to date`);
} else {
  rmSync(out, { recursive: true, force: true });
  for (const [p, buf] of wanted) {
    mkdirSync(dirname(join(out, p)), { recursive: true });
    writeFileSync(join(out, p), buf);
  }
  console.log(`extensions: wrote ${index.extensions.length} to ${relative(root, out)}`);
}
