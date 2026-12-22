// Mock Pine, MQL5 and MQL4 converter for tests and `?engine=mock` (the real one is the conversion service,
//). It maps a few line shapes so the Studio flow can be exercised end to end.
import type {
  ConvertItem,
  ConvertLanguage,
  ConvertParams,
  ConvertResult,
  ConvertService,
  ExportParams,
  ExportResult,
  ExportService,
} from "@glot-studio/engine-client";
import { mockExport } from "./export";

const RULES: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^(indicator|strategy)\("([^"]*)".*\)$/, (m) => `${m[1]} "${m[2]}"`],
  [/^(\w+)\s*=\s*input\.\w+\((.+?)(,.*)?\)$/, (m) => `input ${m[1]} = ${m[2]}`],
  [/^(\w+)\s*=\s*(.+)$/, (m) => `let ${m[1]} = ${m[2]}`],
  [/^(plot\(.+\))$/, (m) => m[1]!],
];

export function mockConvertPine(source: string): ConvertResult {
  const lines = source.split("\n").map((l) => l.trim());
  const out = ["glot 0.3"];
  const lineMap: [number, number][] = [];
  const items: ConvertItem[] = [];
  let converted = 0;
  lines.forEach((line, i) => {
    if (line === "" || line.startsWith("//")) return;
    const rule = RULES.find(([re]) => re.test(line));
    if (rule) {
      out.push(rule[1](line.match(rule[0])!));
      converted++;
    } else {
      out.push(`// not converted: ${line}`);
      items.push({
        line: i + 1,
        code: "GLT-W1301",
        severity: "warning",
        message: "not converted",
      });
    }
    lineMap.push([i + 1, out.length]);
  });
  return {
    glot: out.join("\n") + "\n",
    reportId: `conv-pine-mock-${source.length}`,
    summary: {
      converted,
      warnings: 0,
      notConverted: items.length,
      compatUsed: [],
      aiAssistedLines: 0,
    },
    lineMap,
    items,
  };
}

/** Mock MQL5/MQL4: `#property description` names the indicator, `input`/`extern` lines become
 * inputs, the rest is "not converted". */
export function mockConvertMql(source: string, language: "mql5" | "mql4"): ConvertResult {
  const lines = source.split("\n").map((l) => l.trim());
  const title = /#property\s+description\s+"([^"]+)"/.exec(source)?.[1] ?? "Converted indicator";
  const out = ["glot 0.3", "", `indicator "${title}"`];
  const lineMap: [number, number][] = [];
  const items: ConvertItem[] = [];
  let converted = 0;
  lines.forEach((line, i) => {
    if (line === "" || line.startsWith("//") || line.startsWith("#") || /^[{}]$/.test(line)) return;
    const m = /^(?:input|extern)\s+\w+\s+(\w+)\s*=\s*([^;]+);/.exec(line);
    if (m) {
      out.push(`input ${m[1]} = ${m[2]!.trim()}`);
      converted++;
    } else {
      out.push(`// not converted: ${line}`);
      items.push({ line: i + 1, code: "GLT-W1301", severity: "warning", message: "not converted" });
    }
    lineMap.push([i + 1, out.length]);
  });
  return {
    glot: out.join("\n") + "\n",
    reportId: `conv-${language}-mock-${source.length}`,
    summary: {
      converted,
      warnings: 0,
      notConverted: items.length,
      compatUsed: [],
      aiAssistedLines: 0,
    },
    lineMap,
    items,
  };
}

export class MockConvertService implements ConvertService, ExportService {
  async export(params: ExportParams): Promise<ExportResult> {
    return mockExport(params);
  }

  async convert(language: ConvertLanguage, params: ConvertParams): Promise<ConvertResult> {
    return language === "pine"
      ? mockConvertPine(params.source)
      : mockConvertMql(params.source, language);
  }
}
