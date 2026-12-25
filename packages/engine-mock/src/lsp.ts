// Mock of glot-lsp over the `lsp/message` envelope: full sync, diagnostics, completion, hover,
// and word-based definition, references, rename, formatting and one quick fix.
import { BUILTINS, KEYWORDS, mockParse } from "./syntax";

type Msg = { id?: number; method?: string; params?: Record<string, unknown> };

export class MockLsp {
  private docs = new Map<string, string>();

  handle(msg: Msg): unknown[] {
    const p = (msg.params ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const uri: string = p.textDocument?.uri ?? "";
    const out: unknown[] = [];
    let result: unknown = undefined;
    switch (msg.method) {
      case "initialize":
        result = {
          capabilities: {
            textDocumentSync: 1,
            hoverProvider: true,
            completionProvider: {},
            definitionProvider: true,
            referencesProvider: true,
            renameProvider: { prepareProvider: true },
            documentFormattingProvider: true,
            codeActionProvider: true,
          },
          serverInfo: { name: "mock-lsp", version: "0.0.0" },
        };
        break;
      case "shutdown":
        result = null;
        break;
      case "textDocument/didOpen":
        this.docs.set(uri, p.textDocument.text);
        out.push(this.publish(uri));
        break;
      case "textDocument/didChange":
        this.docs.set(uri, p.contentChanges.at(-1).text);
        out.push(this.publish(uri));
        break;
      case "textDocument/didClose":
        this.docs.delete(uri);
        break;
      case "textDocument/completion":
        result = {
          isIncomplete: false,
          items: [
            ...KEYWORDS.map((k) => ({ label: k, kind: 14 })),
            ...BUILTINS.map(([label, detail, documentation]) => ({
              label,
              kind: 3,
              detail,
              documentation,
            })),
          ],
        };
        break;
      case "textDocument/hover":
        result = this.hover(uri, p.position);
        break;
      case "textDocument/definition": {
        const d = this.declaration(uri, p.position);
        result = d ? { uri, range: d } : null;
        break;
      }
      case "textDocument/references":
        result = this.uses(uri, p.position).map((range) => ({ uri, range }));
        break;
      case "textDocument/prepareRename": {
        const d = this.declaration(uri, p.position);
        result = d ? { range: d, placeholder: this.wordAt(uri, p.position) } : null;
        break;
      }
      case "textDocument/rename":
        if (!/^[A-Za-z_]\w*$/.test(p.newName) || KEYWORDS.includes(p.newName)) {
          out.push({
            jsonrpc: "2.0",
            id: msg.id,
            error: { code: -32803, message: `\`${p.newName}\` is not a valid Glot name` },
          });
          return out;
        }
        result = {
          changes: {
            [uri]: this.uses(uri, p.position).map((range) => ({ range, newText: p.newName })),
          },
        };
        break;
      case "textDocument/formatting": {
        const text = this.docs.get(uri) ?? "";
        const out2 = text.replace(/[ \t]+$/gm, "");
        const lines = text.split("\n").length;
        result =
          out2 === text
            ? []
            : [
                {
                  range: { start: { line: 0, character: 0 }, end: { line: lines, character: 0 } },
                  newText: out2,
                },
              ];
        break;
      }
      case "textDocument/codeAction": {
        const text = this.docs.get(uri) ?? "";
        const at = { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };
        result = /^\s*glot\s/.test(text)
          ? []
          : [
              {
                title: "Add `glot 0.3` at the top",
                kind: "quickfix",
                isPreferred: true,
                edit: { changes: { [uri]: [{ range: at, newText: "glot 0.3\n" }] } },
              },
            ];
        break;
      }
      default:
        if (msg.id !== undefined) result = null;
    }
    if (msg.id !== undefined) out.unshift({ jsonrpc: "2.0", id: msg.id, result });
    return out;
  }

  private publish(uri: string) {
    const e = mockParse(this.docs.get(uri) ?? "");
    const diagnostics = e
      ? [
          {
            range: {
              start: { line: e.line - 1, character: e.col - 1 },
              end: { line: e.line - 1, character: e.col },
            },
            severity: 1,
            code: "GLT-E0001",
            source: "glot",
            message: e.message,
          },
        ]
      : fixedLots(this.docs.get(uri) ?? "");
    return {
      jsonrpc: "2.0",
      method: "textDocument/publishDiagnostics",
      params: { uri, diagnostics },
    };
  }

  private hover(uri: string, pos: { line: number; character: number }) {
    const row = (this.docs.get(uri) ?? "").split("\n")[pos.line] ?? "";
    const before = /[\w.]*$/.exec(row.slice(0, pos.character))?.[0] ?? "";
    const after = /^[\w.]*/.exec(row.slice(pos.character))?.[0] ?? "";
    const word = before + after;
    const b = BUILTINS.find(([n]) => n === word);
    if (b) return { contents: { kind: "markdown", value: "```glot\n" + b[1] + "\n```\n" + b[2] } };
    return null;
  }

  private wordAt(uri: string, pos: { line: number; character: number }): string {
    const row = (this.docs.get(uri) ?? "").split("\n")[pos.line] ?? "";
    const before = /\w*$/.exec(row.slice(0, pos.character))?.[0] ?? "";
    const after = /^\w*/.exec(row.slice(pos.character))?.[0] ?? "";
    return before + after;
  }

  /** Every whole-word use of the name under the cursor (not after a `.`). */
  private uses(uri: string, pos: { line: number; character: number }) {
    const word = this.wordAt(uri, pos);
    if (!word || !this.declaration(uri, pos)) return [];
    const out: {
      start: { line: number; character: number };
      end: { line: number; character: number };
    }[] = [];
    (this.docs.get(uri) ?? "").split("\n").forEach((row, line) => {
      for (const m of row.matchAll(new RegExp(`(?<![\\w.])${word}(?!\\w)`, "g"))) {
        const c = m.index ?? 0;
        out.push({ start: { line, character: c }, end: { line, character: c + word.length } });
      }
    });
    return out;
  }

  /** The `let|mut|var|input|fn NAME` that declares the name under the cursor. */
  private declaration(uri: string, pos: { line: number; character: number }) {
    const word = this.wordAt(uri, pos);
    if (!word) return null;
    const rows = (this.docs.get(uri) ?? "").split("\n");
    for (let line = 0; line < rows.length; line++) {
      const m = new RegExp(`^(\\s*(?:let|mut|var|input|fn)\\s+)${word}\\b`).exec(rows[line]!);
      if (m) {
        const c = m[1]!.length;
        return { start: { line, character: c }, end: { line, character: c + word.length } };
      }
    }
    return null;
  }
}

/** The engine's warning for `lots(...)`, so the Studio's warnings can be tried without it. */
function fixedLots(text: string) {
  return text.split("\n").flatMap((row, line) => {
    const character = row.search(/\blots\(/);
    if (character < 0) return [];
    return [
      {
        range: { start: { line, character }, end: { line, character: character + 1 } },
        severity: 2,
        code: "GLT-W0301",
        source: "glot",
        message: "`lots(...)` is a fixed volume\nFix: Use `risk_pct` or `equity_pct`",
      },
    ];
  });
}
