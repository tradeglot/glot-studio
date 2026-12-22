// Editing features over glot-lsp: go to definition, references, rename, formatting and quick
// fixes. Each Monaco provider sends one LSP request through `ask` and maps the answer.
import type * as Monaco from "monaco-editor";
import { toLspPosition, type LspRange } from "./convert";
import { LANGUAGE_ID } from "./monarch";

/** One LSP request: the result, or the error message the server sent. */
export type Ask = (
  method: string,
  params: unknown,
) => Promise<{ result?: unknown; error?: string }>;

interface LspLocation {
  uri: string;
  range: LspRange;
}
interface LspTextEdit {
  range: LspRange;
  newText: string;
}
interface LspCodeAction {
  title: string;
  kind?: string;
  isPreferred?: boolean;
  edit?: { changes?: Record<string, LspTextEdit[]> };
}

/** LSP range (0-based) to a Monaco range (1-based). */
export function toMonacoRange(r: LspRange) {
  return {
    startLineNumber: r.start.line + 1,
    startColumn: r.start.character + 1,
    endLineNumber: r.end.line + 1,
    endColumn: r.end.character + 1,
  };
}

/** LSP `changes` to Monaco workspace text edits. */
export function toWorkspaceEdit(
  monaco: typeof Monaco,
  changes: Record<string, LspTextEdit[]> | undefined,
): Monaco.languages.WorkspaceEdit {
  const edits: Monaco.languages.IWorkspaceTextEdit[] = [];
  for (const [uri, list] of Object.entries(changes ?? {})) {
    for (const e of list) {
      edits.push({
        resource: monaco.Uri.parse(uri),
        textEdit: { range: toMonacoRange(e.range), text: e.newText },
        versionId: undefined,
      });
    }
  }
  return { edits };
}

export interface EditingText {
  /** Shown when rename is asked on something that is not a name declared in the file. */
  cannotRename: string;
}

export function registerEditing(
  monaco: typeof Monaco,
  ask: Ask,
  text: EditingText = { cannotRename: "Only names declared in this file can be renamed." },
): Monaco.IDisposable[] {
  const doc = (model: Monaco.editor.ITextModel, position?: Monaco.Position) => ({
    textDocument: { uri: model.uri.toString() },
    ...(position ? { position: toLspPosition(position) } : {}),
  });
  const loc = (l: LspLocation): Monaco.languages.Location => ({
    uri: monaco.Uri.parse(l.uri),
    range: toMonacoRange(l.range),
  });
  const L = monaco.languages;
  return [
    L.registerDefinitionProvider(LANGUAGE_ID, {
      provideDefinition: async (model, position) => {
        const r = (await ask("textDocument/definition", doc(model, position))).result;
        return r ? loc(r as LspLocation) : null;
      },
    }),
    L.registerReferenceProvider(LANGUAGE_ID, {
      provideReferences: async (model, position, context) => {
        const r = await ask("textDocument/references", {
          ...doc(model, position),
          context: { includeDeclaration: context.includeDeclaration },
        });
        return ((r.result as LspLocation[] | null) ?? []).map(loc);
      },
    }),
    L.registerRenameProvider(LANGUAGE_ID, {
      provideRenameEdits: async (model, position, newName) => {
        const r = await ask("textDocument/rename", { ...doc(model, position), newName });
        if (r.error) return { edits: [], rejectReason: r.error };
        const edit = r.result as { changes?: Record<string, LspTextEdit[]> } | null;
        return toWorkspaceEdit(monaco, edit?.changes);
      },
      resolveRenameLocation: async (model, position) => {
        const r = (await ask("textDocument/prepareRename", doc(model, position))).result as {
          range: LspRange;
          placeholder: string;
        } | null;
        if (!r)
          return { range: new monaco.Range(1, 1, 1, 1), text: "", rejectReason: text.cannotRename };
        return { range: toMonacoRange(r.range), text: r.placeholder };
      },
    }),
    L.registerDocumentFormattingEditProvider(LANGUAGE_ID, {
      provideDocumentFormattingEdits: async (model, options) => {
        const r = await ask("textDocument/formatting", {
          ...doc(model),
          options: { tabSize: options.tabSize, insertSpaces: options.insertSpaces },
        });
        return ((r.result as LspTextEdit[] | null) ?? []).map((e) => ({
          range: toMonacoRange(e.range),
          text: e.newText,
        }));
      },
    }),
    L.registerCodeActionProvider(LANGUAGE_ID, {
      provideCodeActions: async (model, range, context) => {
        const r = await ask("textDocument/codeAction", {
          ...doc(model),
          range: {
            start: { line: range.startLineNumber - 1, character: range.startColumn - 1 },
            end: { line: range.endLineNumber - 1, character: range.endColumn - 1 },
          },
          context: { diagnostics: [] },
        });
        const actions = ((r.result as LspCodeAction[] | null) ?? []).map((a) => ({
          title: a.title,
          kind: a.kind ?? "quickfix",
          isPreferred: a.isPreferred,
          diagnostics: [...context.markers],
          edit: toWorkspaceEdit(monaco, a.edit?.changes),
        }));
        return { actions, dispose: () => undefined };
      },
    }),
  ];
}
