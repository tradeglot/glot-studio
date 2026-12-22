// Monaco themes for Glot code (brand skill §4.6): keywords text.accent, strings teal,
// numbers blue, comments muted; errors and warnings in sell orange (never gold).
import type { editor } from "monaco-editor";
import { brand } from "./tokens";

export const THEME_DARK = "glot-dark";
export const THEME_LIGHT = "glot-light";

function theme(mode: "dark" | "light"): editor.IStandaloneThemeData {
  const c = brand[mode];
  const hex = (s: string) => s.slice(1);
  return {
    base: mode === "dark" ? "vs-dark" : "vs",
    inherit: true,
    rules: [
      { token: "keyword", foreground: hex(c.accentText), fontStyle: "bold" },
      { token: "keyword.context", foreground: hex(c.accentText) },
      { token: "string", foreground: hex(c.paper) },
      { token: "number", foreground: hex(c.up) },
      { token: "comment", foreground: hex(c.muted), fontStyle: "italic" },
      { token: "operator", foreground: hex(c.text) },
      { token: "identifier", foreground: hex(c.text) },
    ],
    colors: {
      "editor.background": c.bg,
      "editor.foreground": c.text,
      "editorLineNumber.foreground": c.muted,
      "editorLineNumber.activeForeground": c.text,
      "editor.lineHighlightBackground": c.surface,
      "editor.selectionBackground": c.surface2,
      "editorCursor.foreground": c.accentText,
      "editorError.foreground": c.down,
      "editorWarning.foreground": c.down,
      "editorWidget.background": c.surface,
      "editorWidget.border": c.border,
      "editorSuggestWidget.background": c.surface,
      "editorSuggestWidget.border": c.border,
      "editorHoverWidget.background": c.surface,
      "editorHoverWidget.border": c.border,
    },
  };
}

export const themes = { [THEME_DARK]: theme("dark"), [THEME_LIGHT]: theme("light") };
