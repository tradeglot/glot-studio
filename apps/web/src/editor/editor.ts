// The code editor: one Monaco model per workspace file, the active one shown.
import { LANGUAGE_ID, THEME_DARK, THEME_LIGHT } from "@glot-studio/glot-language";
import type { Workspace } from "../workspace/workspace";
import { monaco } from "./monaco";

export function fileUri(path: string) {
  return monaco.Uri.parse(`file:///${path}`);
}

export function pathOf(uri: string): string {
  return decodeURIComponent(uri.replace(/^file:\/\/\//, ""));
}

function languageOf(path: string): string {
  if (path.endsWith(".glot")) return LANGUAGE_ID;
  if (path.endsWith(".json")) return "json";
  if (path.endsWith(".toml")) return "ini";
  return "plaintext";
}

export class CodeEditor {
  readonly editor: monaco.editor.IStandaloneCodeEditor;
  private models = new Map<string, monaco.editor.ITextModel>();

  constructor(
    host: HTMLElement,
    private readonly ws: Workspace,
    onCursor: (line: number, col: number) => void,
  ) {
    this.editor = monaco.editor.create(host, {
      model: null,
      automaticLayout: true,
      fontFamily: "'JetBrains Mono', Menlo, monospace",
      fontSize: 14,
      lineHeight: 20,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      tabSize: 4,
      fontLigatures: false,
      // Colored brackets would use gold, which is reserved for real money (brand rule 2).
      bracketPairColorization: { enabled: false },
      "semanticHighlighting.enabled": false,
    });
    this.editor.onDidChangeCursorPosition((e) =>
      onCursor(e.position.lineNumber, e.position.column),
    );
    ws.onChange(() => this.sync());
    this.sync();
  }

  applyPrefs(p: { fontSize: number; wordWrap: boolean; minimap: boolean }): void {
    this.editor.updateOptions({
      fontSize: p.fontSize,
      lineHeight: Math.round(p.fontSize * 1.45),
      wordWrap: p.wordWrap ? "on" : "off",
      minimap: { enabled: p.minimap },
    });
  }

  setTheme(mode: "dark" | "light"): void {
    monaco.editor.setTheme(mode === "dark" ? THEME_DARK : THEME_LIGHT);
  }

  /** Jump to a position in a file (from the Problems panel). */
  reveal(path: string, line: number, col: number): void {
    this.ws.open(path);
    this.editor.setPosition({ lineNumber: line, column: col });
    this.editor.revealLineInCenter(line);
    this.editor.focus();
  }

  /** Replaces a file's text as one undoable edit (accepted AI changes). */
  setContent(path: string, text: string): void {
    this.sync();
    const model = this.models.get(path);
    if (!model) return;
    model.pushStackElement();
    model.pushEditOperations([], [{ range: model.getFullModelRange(), text }], () => null);
    model.pushStackElement();
  }

  private sync(): void {
    for (const [path, content] of this.ws.files) {
      if (this.models.has(path)) continue;
      const model = monaco.editor.createModel(content, languageOf(path), fileUri(path));
      model.onDidChangeContent(() => this.ws.update(path, model.getValue()));
      this.models.set(path, model);
    }
    for (const [path, model] of this.models) {
      if (this.ws.files.has(path)) continue;
      model.dispose();
      this.models.delete(path);
    }
    const active = this.ws.active ? this.models.get(this.ws.active) : null;
    if (this.editor.getModel() !== (active ?? null)) this.editor.setModel(active ?? null);
  }
}
