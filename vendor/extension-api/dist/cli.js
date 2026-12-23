#!/usr/bin/env node
import {
  checkPackage
} from "./chunk-RLUHPWF6.js";
import "./chunk-2H2YX56C.js";
import "./chunk-KSMRSD2X.js";

// src/cli.ts
var [command, ...dirs] = process.argv.slice(2);
if (command !== "check" || !dirs.length) {
  console.error("Usage: glot-extension check FOLDER [FOLDER...]");
  process.exit(2);
}
var failed = false;
for (const dir of dirs) {
  const { ok, errors, manifest } = await checkPackage(dir);
  if (ok) console.log(`ok ${manifest.extension.id} ${manifest.extension.version}`);
  else {
    failed = true;
    console.error(`${dir}:
${errors.map((e) => `  ${e}`).join("\n")}`);
  }
}
process.exit(failed ? 1 : 0);
