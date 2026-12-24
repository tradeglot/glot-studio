import {
  checkManifest,
  checkTheme
} from "./chunk-2H2YX56C.js";
import {
  LIMITS
} from "./chunk-KSMRSD2X.js";

// src/package.ts
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { init, parse } from "es-module-lexer";
async function moduleErrors(path, code) {
  await init;
  let imports, exports;
  try {
    [imports, exports] = parse(code);
  } catch (e) {
    return [`${path}: not a valid ES module (${e.message.split("\n")[0]})`];
  }
  const errors = imports.filter((i) => i.d !== -2).map((i) => `${path}: imports ${i.n ? `"${i.n}"` : "a module"}; bundle it into this file`);
  if (!exports.some((e) => e.n === "default" || e.n === "activate"))
    errors.push(`${path}: has no default export and no activate()`);
  return errors;
}
async function checkPackage(dir) {
  const toml = join(dir, "glot-extension.toml");
  if (!existsSync(toml)) return { ok: false, errors: ["glot-extension.toml is missing"] };
  const check = checkManifest(readFileSync(toml, "utf8"));
  if (!check.ok) return { ok: false, errors: check.errors };
  const { manifest } = check;
  const errors = [];
  const read = (path) => {
    const file = join(dir, path);
    if (!existsSync(file)) {
      errors.push(`${path}: missing`);
      return null;
    }
    const bytes = readFileSync(file);
    if (bytes.length > LIMITS.fileBytes) errors.push(`${path}: larger than 512 KB`);
    return bytes.toString("utf8");
  };
  const { main } = manifest.extension;
  const code = main ? read(main) : null;
  if (main && code !== null) errors.push(...await moduleErrors(main, code));
  for (const { path } of manifest.contributes.themes ?? []) {
    const text = read(path);
    if (text === null) continue;
    try {
      errors.push(...checkTheme(JSON.parse(text)).map((e) => `${path}: ${e}`));
    } catch {
      errors.push(`${path}: not valid JSON`);
    }
  }
  return { ok: errors.length === 0, errors, manifest };
}

export {
  checkPackage
};
