// Registers the Glot language and themes with a Monaco instance (idempotent).
import type * as Monaco from "monaco-editor";
import { LANGUAGE_ID, languageConfiguration, monarch } from "./monarch";
import { themes } from "./theme";

const done = new WeakSet<object>();

export function registerGlot(monaco: typeof Monaco): void {
  if (done.has(monaco)) return;
  done.add(monaco);
  monaco.languages.register({ id: LANGUAGE_ID, extensions: [".glot"], aliases: ["Glot"] });
  monaco.languages.setLanguageConfiguration(LANGUAGE_ID, languageConfiguration);
  monaco.languages.setMonarchTokensProvider(LANGUAGE_ID, monarch);
  for (const [name, data] of Object.entries(themes)) monaco.editor.defineTheme(name, data);
}
