// Picks the conversion service. Real: the TradeGlot conversion service over HTTPS,
// at CONVERT_URL or `?convert=<url>`; a local test build serves the same endpoint from the
// glot CLI. Mock engine mode uses the mock converter.
import {
  HttpConvertService,
  type ConvertLanguage,
  type ConvertService,
  type ExportService,
} from "@glot-studio/engine-client";
import { engineMode } from "../engine";

export const CONVERT_URL = import.meta.env.VITE_CONVERT_URL ?? "/api/engine";

export async function convertService(): Promise<ConvertService & ExportService> {
  if (engineMode() === "mock") {
    const { MockConvertService } = await import("@glot-studio/engine-mock");
    return new MockConvertService();
  }
  const q = new URLSearchParams(location.search).get("convert");
  return new HttpConvertService(new URL(q ?? CONVERT_URL, location.href).href);
}

/** `My Script.pine` (or `.mq5`, `.mq4`) → `src/my_script.glot`, unique among `taken`. */
export function glotName(source: string, taken: Iterable<string>): string {
  const base =
    source
      .replace(/\.(pine|txt|mq5|mq4|mqh)$/i, "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "") // drop accents: "Kèo" -> "Keo"
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .replace(/^(.{1,40})(_.*)?$/, "$1") // at most 40 characters, cut between words
      .replace(/_+$/, "") || "converted";
  const used = new Set(taken);
  let name = `src/${base}.glot`;
  for (let n = 2; used.has(name); n++) name = `src/${base}_${n}.glot`;
  return name;
}

/** Title from `indicator("…")` / `strategy("…")`, used to name a pasted script. */
export function pineTitle(source: string): string | null {
  const decl = /^\s*(?:indicator|strategy|library)\s*\((.*)$/m.exec(source)?.[1] ?? "";
  const named = /\btitle\s*=\s*["']([^"']+)["']/.exec(decl)?.[1];
  return named ?? /^\s*["']([^"']+)["']/.exec(decl)?.[1] ?? null;
}

/** The language of a file or pasted text: the file extension first, then telltale code. */
export function detectLanguage(source: string, fileName: string | null): ConvertLanguage {
  const ext = /\.(\w+)$/.exec(fileName ?? "")?.[1]?.toLowerCase();
  if (ext === "mq5") return "mql5";
  if (ext === "mq4") return "mql4";
  if (ext === "pine") return "pine";
  if (/^\s*\/\/\s*@version\s*=/m.test(source)) return "pine";
  if (/^\s*#property\s|\bOn(Tick|Calculate|Init)\s*\(/m.test(source)) {
    return /^\s*(extern\s|int\s+start\s*\()/m.test(source) ? "mql4" : "mql5";
  }
  if (/^\s*(extern\s|int\s+start\s*\()/m.test(source)) return "mql4";
  return "pine";
}

/** Title from a literal `INDICATOR_SHORTNAME` or `#property description`; the copyright line
 * names the author, not the script, so it is not used. */
export function mqlTitle(source: string): string | null {
  const short = /INDICATOR_SHORTNAME\s*,\s*"([^"]+)"/.exec(source)?.[1];
  const desc = /^\s*#property\s+description\s+"([^"]+)"/m.exec(source)?.[1];
  return short ?? desc ?? null;
}

/** A title for naming the converted file. */
export function sourceTitle(source: string, language: ConvertLanguage): string | null {
  return language === "pine" ? pineTitle(source) : mqlTitle(source);
}
