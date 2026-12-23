// "Load from a folder": an extension under development, read from this computer. It gets the
// registry's checks for the manifest and theme files, then the same consent and sandbox as any
// other extension. Loaded on demand, because the TOML reader and schema checks are not small.
import { LIMITS } from "@tradeglotnpm/extension-api";
import { checkManifest, checkTheme } from "@tradeglotnpm/extension-api/manifest";
import { checkManifest as checkForStudio } from "./manifest";
import type { RegistryEntry } from "./registry";

/** Files of a picked folder by their path inside it (the folder's own name removed). */
export function byPath(files: Iterable<File>): Map<string, File> {
  const out = new Map<string, File>();
  for (const f of files) out.set((f.webkitRelativePath || f.name).replace(/^[^/]*\//, ""), f);
  return out;
}

/** The entry for a folder, or an error that names every problem. */
export async function readFolder(files: Map<string, File>): Promise<RegistryEntry> {
  const toml = files.get("glot-extension.toml");
  if (!toml) throw new Error("glot-extension.toml is missing");
  const check = checkManifest(await toml.text());
  if (!check.ok) throw new Error(check.errors.join("\n"));
  const { manifest } = check;
  const errors = checkForStudio(manifest);
  const local = new Map<string, string>();
  const read = async (path: string) => {
    const f = files.get(path);
    if (!f) errors.push(`${path}: missing`);
    else if (f.size > LIMITS.fileBytes) errors.push(`${path}: larger than 512 KB`);
    else local.set(path, await f.text());
  };
  if (manifest.extension.main) await read(manifest.extension.main);
  for (const { path } of manifest.contributes.themes ?? []) {
    await read(path);
    const text = local.get(path);
    if (text === undefined) continue;
    try {
      errors.push(...checkTheme(JSON.parse(text)).map((e) => `${path}: ${e}`));
    } catch {
      errors.push(`${path}: not valid JSON`);
    }
  }
  if (errors.length) throw new Error(errors.join("\n"));
  return { manifest, base: "", files: {}, local };
}
