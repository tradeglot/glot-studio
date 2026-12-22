// Mock `convert/export` for tests and `?engine=mock`: a few Glot line shapes to Pine-like or
// MQL-like text, so the Studio's export dialog can be exercised end to end. Not the real exporter.
import type { ExportItem, ExportParams, ExportResult } from "@glot-studio/engine-client";

export function mockExport({ source, target }: ExportParams): ExportResult {
  const pine = target === "pine-v6";
  const out = ["// Exported by the mock engine. Trading involves risk."];
  if (pine) out.push("//@version=6");
  if (target === "mql4") out.push("#property strict");
  const items: ExportItem[] = [];
  let statements = 0;
  source.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (line === "" || line.startsWith("//") || line.startsWith("glot ")) return;
    statements++;
    const title = /^(?:indicator|strategy|expert) "([^"]*)"/.exec(line)?.[1];
    if (title) out.push(pine ? `indicator("${title}")` : `#property description "${title}"`);
    else if (line.includes("ml.load")) {
      out.push(`// TODO GLT-X0301: ${line}`);
      items.push({ line: i + 1, code: "GLT-X0301", level: "none", message: "ML model" });
    } else out.push(line.replace(/^(let|input) /, ""));
  });
  const none = items.length;
  return {
    target,
    code: out.join("\n") + "\n",
    exportId: `export-mock-${source.length}`,
    summary: { statements, approx: 0, none, complete: none === 0 },
    items,
  };
}
