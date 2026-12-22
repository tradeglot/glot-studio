// Pure LSP <-> Monaco conversions, kept free of Monaco imports so they test in Node.

export interface LspPosition {
  line: number;
  character: number;
}
export interface LspRange {
  start: LspPosition;
  end: LspPosition;
}
export interface LspDiagnostic {
  range: LspRange;
  severity?: 1 | 2 | 3 | 4;
  code?: string | number;
  source?: string;
  message: string;
}

/** Monaco's MarkerSeverity values (Hint 1, Info 2, Warning 4, Error 8). */
export const MarkerSeverity = { Hint: 1, Info: 2, Warning: 4, Error: 8 } as const;

export interface MarkerData {
  severity: number;
  message: string;
  code?: string;
  source?: string;
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
}

export function toMarker(d: LspDiagnostic): MarkerData {
  const severity =
    d.severity === 2
      ? MarkerSeverity.Warning
      : d.severity === 3
        ? MarkerSeverity.Info
        : d.severity === 4
          ? MarkerSeverity.Hint
          : MarkerSeverity.Error;
  const startLineNumber = d.range.start.line + 1;
  const startColumn = d.range.start.character + 1;
  let endLineNumber = d.range.end.line + 1;
  let endColumn = d.range.end.character + 1;
  if (
    endLineNumber < startLineNumber ||
    (endLineNumber === startLineNumber && endColumn <= startColumn)
  ) {
    endLineNumber = startLineNumber;
    endColumn = startColumn + 1;
  }
  return {
    severity,
    message: d.message,
    code: d.code === undefined ? undefined : String(d.code),
    source: d.source,
    startLineNumber,
    startColumn,
    endLineNumber,
    endColumn,
  };
}

/** Monaco position (1-based) to LSP position (0-based). */
export function toLspPosition(p: { lineNumber: number; column: number }): LspPosition {
  return { line: p.lineNumber - 1, character: p.column - 1 };
}

/** LSP CompletionItemKind to Monaco CompletionItemKind (Function, Keyword, Variable, Text). */
export function toMonacoCompletionKind(kind: number | undefined): number {
  switch (kind) {
    case 3:
      return 1; // Function
    case 14:
      return 17; // Keyword
    case 6:
      return 4; // Variable
    default:
      return 18; // Text
  }
}

/** LSP hover contents (MarkupContent, string or MarkedString[]) to Markdown strings. */
export function hoverMarkdown(contents: unknown): string[] {
  if (!contents) return [];
  if (typeof contents === "string") return [contents];
  if (Array.isArray(contents)) return contents.flatMap(hoverMarkdown);
  const c = contents as { value?: string; language?: string };
  if (c.language && c.value) return ["```" + c.language + "\n" + c.value + "\n```"];
  return c.value ? [c.value] : [];
}
