// Outline of a Glot file (design §4.6.2 Explorer "outline of the active file"): the program
// declaration, inputs, constants, types, functions, events, top-level values, plots and tests,
// read from the source lines so it follows typing without the engine.

export type OutlineKind =
  "program" | "input" | "const" | "type" | "fn" | "event" | "value" | "plot" | "test";

export interface OutlineItem {
  kind: OutlineKind;
  name: string;
  line: number;
}

const RULES: [OutlineKind, RegExp][] = [
  ["program", /^(?:indicator|strategy|expert|library)\s+"([^"]+)"/],
  ["input", /^input\s+([A-Za-z_]\w*)/],
  ["const", /^(?:export\s+)?const\s+([A-Za-z_]\w*)/],
  ["type", /^(?:export\s+)?(?:class|struct|enum|interface)\s+([A-Za-z_]\w*)/],
  ["fn", /^(?:export\s+)?fn\s+([A-Za-z_]\w*)/],
  ["event", /^(on_[a-z]+)\b/],
  ["test", /^test\s+"([^"]+)"/],
  ["value", /^(?:let|var|varip)\s+([A-Za-z_]\w*)/],
];

const PLOT = /\bplot\w*\s*\([^"\n]*"([^"]+)"/;

export function outline(source: string): OutlineItem[] {
  const out: OutlineItem[] = [];
  let depth = 0;
  source.split("\n").forEach((raw, i) => {
    const code = raw.replace(/\/\/.*$/, "");
    const text = code.trim();
    if (depth === 0 && text) {
      const hit = RULES.find(([, re]) => re.test(text));
      if (hit) out.push({ kind: hit[0], name: hit[1].exec(text)![1]!, line: i + 1 });
    }
    const plot = PLOT.exec(code);
    if (plot) out.push({ kind: "plot", name: plot[1]!, line: i + 1 });
    for (const ch of code.replace(/"(?:[^"\\]|\\.)*"/g, "")) {
      if (ch === "{") depth++;
      else if (ch === "}") depth = Math.max(0, depth - 1);
    }
  });
  return out;
}

/** What the file declares: an indicator only draws, a library never runs by itself. */
export function programKind(source: string): "indicator" | "strategy" | "expert" | "library" {
  const line = outline(source).find((o) => o.kind === "program")?.line ?? 0;
  const word = /^\s*(strategy|expert|library)\b/.exec(source.split("\n")[line - 1] ?? "")?.[1];
  return (word as "strategy" | "expert" | "library" | undefined) ?? "indicator";
}
