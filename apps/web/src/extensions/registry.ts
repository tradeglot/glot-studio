// The extension registry as the Studio sees it: a reviewed index (`/extensions/index.json`, built
// by scripts/build-extensions.mjs from the extensions in apps/web/public/extensions/) with a
// SHA-256 for every file, and the user's installed list in localStorage. Files whose hash does not
// match are refused; an extension the index marks revoked is disabled.
import { THEME_TOKENS } from "@tradeglotnpm/extension-api";
import { checkManifest, type Manifest } from "./manifest";

export const REGISTRY_URL = "/extensions/index.json";

export interface RegistryEntry {
  manifest: Manifest;
  /** Folder of the files, ending in "/". */
  base: string;
  /** path -> SHA-256 hex of the file. */
  files: Record<string, string>;
  revoked?: boolean;
  /** Contents of a folder loaded from this computer (local.ts); it is not in the registry. */
  local?: Map<string, string>;
}

export interface Installed {
  id: string;
  version: string;
  enabled: boolean;
  manifest: Manifest;
}

const KEY = "glot-studio.extensions";
const THEME_KEY = "glot-studio.extension-theme";

export async function loadRegistry(url = REGISTRY_URL): Promise<RegistryEntry[]> {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw new Error(`registry: HTTP ${r.status}`);
  const index = (await r.json()) as { extensions?: RegistryEntry[] };
  return (index.extensions ?? []).filter((e) => checkManifest(e.manifest).length === 0);
}

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** One file of an entry, checked against the index hash. */
export async function loadFile(entry: RegistryEntry, path: string): Promise<string> {
  if (entry.local) {
    const text = entry.local.get(path);
    if (text === undefined) throw new Error(`${path} is not in the folder`);
    return text;
  }
  const want = entry.files[path];
  if (!want) throw new Error(`${path} is not in the package`);
  const r = await fetch(entry.base + path);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  const bytes = await r.arrayBuffer();
  if ((await sha256(bytes)) !== want) throw new Error(`${path} does not match the registry hash`);
  return new TextDecoder().decode(bytes);
}

export function loadInstalled(): Installed[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Installed[];
    return Array.isArray(v) ? v.filter((i) => i && i.id && i.manifest) : [];
  } catch {
    return [];
  }
}

export function saveInstalled(list: Installed[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // storage unavailable: the list lasts for this page only
  }
}

const COLOR = /^#[0-9a-fA-F]{6}$/;

let watching = false;

/** Sets the theme's colors while the Studio is in the theme's mode (dark or light). */
export function applyTheme(theme: ActiveTheme | null): void {
  const root = document.documentElement;
  if (!watching) {
    watching = true;
    new MutationObserver(() => applyTheme(loadActiveTheme())).observe(root, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
  }
  for (const k of THEME_TOKENS) root.style.removeProperty(`--tg-${k}`);
  const mode = root.dataset.theme === "light" ? "light" : "dark";
  if (!theme || theme.kind !== mode) return;
  const colors = theme.colors;
  for (const k of THEME_TOKENS)
    if (COLOR.test(colors[k] ?? "")) root.style.setProperty(`--tg-${k}`, colors[k]!);
}

export interface ActiveTheme {
  ext: string;
  id: string;
  kind: "dark" | "light";
  colors: Record<string, string>;
}

export function loadActiveTheme(): ActiveTheme | null {
  try {
    return JSON.parse(localStorage.getItem(THEME_KEY) ?? "null") as ActiveTheme | null;
  } catch {
    return null;
  }
}

export function saveActiveTheme(t: ActiveTheme | null): void {
  try {
    if (t) localStorage.setItem(THEME_KEY, JSON.stringify(t));
    else localStorage.removeItem(THEME_KEY);
  } catch {
    // ignore
  }
  applyTheme(t);
}
