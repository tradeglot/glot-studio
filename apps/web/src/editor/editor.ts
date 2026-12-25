// The code editor: one Monaco model per workspace file, the active one shown.
import { LANGUAGE_ID, THEME_DARK, THEME_LIGHT } from "@glot-studio/glot-language";
import type { Workspace } from "../workspace/workspace";
import { monaco } from "./monaco";

export function fileUri(path: string) {
  return monaco.Uri.parse(`file:///${path}`);
}

/** Keys for `CodeEditor.addAction`. */
export const RUN_KEYS = [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, monaco.KeyCode.F7];
export const FULL_KEYS = [monaco.KeyMod.Alt | monaco.KeyCode.Enter];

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
  /** Cursor, selection and scroll of files that are not shown now. */
  private views = new Map<string, monaco.editor.ICodeEditorViewState | null>();
  private shown: string | null = null;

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
    ws.onRename((from, to) => {
      if (this.shown === from) {
        this.views.set(to, this.editor.saveViewState());
        this.shown = null;
      } else this.views.set(to, this.views.get(from) ?? null);
      this.views.delete(from);
    });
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

  /** Adds a command with its keys to the editor (also listed under F1). */
  addAction(id: string, label: string, keybindings: number[], run: () => void): void {
    this.editor.addAction({ id, label, keybindings, run });
  }

  /** Runs one of the editor's own commands, such as formatting or find and replace. */
  command(id: string): void {
    this.editor.focus();
    this.editor.trigger("menu", id, {});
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
      if (this.shown === path) this.shown = null;
      model.dispose();
      this.models.delete(path);
      this.views.delete(path);
    }
    const next = this.ws.active;
    const active = next ? this.models.get(next) : null;
    if (this.editor.getModel() === (active ?? null)) return;
    if (this.shown) this.views.set(this.shown, this.editor.saveViewState());
    this.editor.setModel(active ?? null);
    this.shown = active ? next : null;
    const view = next ? this.views.get(next) : null;
    if (view) this.editor.restoreViewState(view);
  }
}
