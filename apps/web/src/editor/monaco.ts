// Monaco set-up: the editor API plus its features (generated list, no bundled languages),
// the base editor worker and the Glot language. Glot language services come from the
// engine (see editor/lsp.ts).
import "./generated/monaco-features";
import * as monaco from "monaco-esm/editor/editor.api.js";
import EditorWorker from "monaco-esm/editor/editor.worker.js?worker";
import { registerGlot } from "@glot-studio/glot-language";

self.MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
};

registerGlot(monaco);

export { monaco };
