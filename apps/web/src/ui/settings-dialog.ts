// Settings (design §4.6.2): editor, appearance (theme, chart candles), language, AI and privacy.
// Every choice is per viewer and applies at once; a language change reloads the page.
import { getLang, t, type Lang } from "../i18n";
import { chooseLang } from "../i18n/sync";
import { FONT_SIZES, loadPrefs, savePrefs, type EditorPrefs } from "../settings/prefs";
import { CANDLE_PRESETS, chooseCandles, currentCandles } from "./candles";
import { desktopSettings } from "../desktop/wire";
import { h } from "./dom";
import { openMcpDialog } from "./mcp-dialog";
import { hubSettings } from "./hub-connect";

export interface SettingsHooks {
  applyEditor: (p: EditorPrefs) => void;
  theme: () => "dark" | "light";
  setTheme: (mode: "dark" | "light") => void;
  openAi: () => void;
  project: string;
}

function row(label: string, control: HTMLElement, hint?: string): HTMLElement {
  return h(
    "label",
    { class: "field settings-row" },
    h("span", {}, label),
    control,
    hint ? h("small", { class: "muted" }, hint) : null,
  );
}

function select(name: string, options: [string, string][], value: string): HTMLSelectElement {
  return h(
    "select",
    { name },
    ...options.map(([v, label]) => h("option", { value: v, selected: v === value }, label)),
  );
}

export function openSettings(hooks: SettingsHooks): HTMLDialogElement {
  const prefs = loadPrefs();
  const font = select(
    "fontSize",
    FONT_SIZES.map((s) => [String(s), `${s} px`]),
    String(prefs.fontSize),
  );
  const wrap = h("input", { type: "checkbox", name: "wordWrap", checked: prefs.wordWrap });
  const minimap = h("input", { type: "checkbox", name: "minimap", checked: prefs.minimap });
  const editorChanged = () => {
    const p = { fontSize: Number(font.value), wordWrap: wrap.checked, minimap: minimap.checked };
    savePrefs(p);
    hooks.applyEditor(p);
  };
  [font, wrap, minimap].forEach((el) => el.addEventListener("change", editorChanged));

  const theme = select(
    "theme",
    [
      ["dark", t("settings.theme.dark")],
      ["light", t("settings.theme.light")],
    ],
    hooks.theme(),
  );
  theme.addEventListener("change", () => hooks.setTheme(theme.value as "dark" | "light"));
  const candles = select(
    "candles",
    CANDLE_PRESETS.map(([id, key]) => [id, t(key)]),
    currentCandles(),
  );
  candles.addEventListener("change", () => chooseCandles(candles.value));
  const lang = select(
    "lang",
    [
      ["en", "English"],
      ["vi", "Tiếng Việt"],
    ],
    getLang(),
  );
  lang.addEventListener("change", () => {
    void chooseLang(lang.value as Lang).then(() => location.reload());
  });

  const dialog = h(
    "dialog",
    { class: "dialog settings", "aria-labelledby": "settings-title" },
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "settings-title" }, t("settings.title")),
      h(
        "fieldset",
        {},
        h("legend", {}, t("settings.editor")),
        row(t("settings.fontSize"), font),
        h("label", { class: "check" }, wrap, t("settings.wordWrap")),
        h("label", { class: "check" }, minimap, t("settings.minimap")),
      ),
      h(
        "fieldset",
        {},
        h("legend", {}, t("settings.appearance")),
        row(t("settings.theme"), theme),
        row(t("chart.candles"), candles, t("settings.candlesHint")),
        row(t("settings.language"), lang, t("settings.languageHint")),
      ),
      h(
        "fieldset",
        {},
        h("legend", {}, t("settings.ai")),
        h("p", { class: "muted" }, t("settings.aiHint")),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-small",
            onclick: () => (dialog.close(), hooks.openAi()),
          },
          t("settings.openAi"),
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-small",
            "data-action": "open-mcp",
            onclick: () => (dialog.close(), openMcpDialog()),
          },
          t("mcp.open"),
        ),
      ),
      hubSettings() ?? "",
      desktopSettings(hooks.project),
      h(
        "fieldset",
        {},
        h("legend", {}, t("settings.privacy")),
        h("p", { class: "muted" }, t("settings.privacyText")),
      ),
      h(
        "div",
        { class: "dialog-actions" },
        h("button", { class: "btn btn-primary", value: "close" }, t("settings.done")),
      ),
    ),
  );
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
