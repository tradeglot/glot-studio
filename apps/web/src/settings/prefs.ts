// Editor preferences (design §4.6.2 Settings "Editor") and the theme, per viewer in localStorage.

export interface EditorPrefs {
  fontSize: number;
  wordWrap: boolean;
  minimap: boolean;
}

export const DEFAULT_PREFS: EditorPrefs = { fontSize: 14, wordWrap: false, minimap: false };
export const FONT_SIZES = [12, 13, 14, 15, 16, 18, 20];
const KEY = "glot-studio.editor";

export function loadPrefs(): EditorPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<EditorPrefs>;
    return {
      fontSize: FONT_SIZES.includes(Number(v.fontSize))
        ? Number(v.fontSize)
        : DEFAULT_PREFS.fontSize,
      wordWrap: v.wordWrap === true,
      minimap: v.minimap === true,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(p: EditorPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // storage blocked: the choice lasts for this page
  }
}

export const THEME_KEY = "glot-studio.theme";

/** The saved theme (dark by default), applied to the page. */
export function loadTheme(): "dark" | "light" {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch {
    // ignore
  }
  const mode = saved === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = mode;
  return mode;
}

let themeSetter: ((mode: "dark" | "light") => void) | null = null;

/** Registers the app's theme setter (editor and chart follow it); returns it unchanged. */
export function useThemeSetter<F extends (mode: "dark" | "light") => void>(fn: F): F {
  themeSetter = fn;
  return fn;
}

/** Sets the theme through the registered setter (Trader settings page). */
export function applyTheme(mode: "dark" | "light"): void {
  if (themeSetter) return themeSetter(mode);
  document.documentElement.dataset.theme = mode;
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {
    // ignore
  }
}
