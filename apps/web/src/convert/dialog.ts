// "Import code" dialog: paste Pine v5/v6, MQL5 or MQL4 source, or open a .pine/.mq5/.mq4 file.
// The language is detected from the file name or the code, and can be set by hand.
import type { ConvertLanguage } from "@glot-studio/engine-client";
import { t, type MessageKey } from "../i18n";
import { h } from "../ui/dom";
import { detectLanguage } from "./service";

export interface SourceInput {
  source: string;
  language: ConvertLanguage;
  /** File name when opened from disk, else null. */
  fileName: string | null;
}

const LANGUAGES: [ConvertLanguage | "auto", MessageKey][] = [
  ["auto", "convert.lang.auto"],
  ["pine", "convert.lang.pine"],
  ["mql5", "convert.lang.mql5"],
  ["mql4", "convert.lang.mql4"],
];

export function askSource(): Promise<SourceInput | null> {
  let fileName: string | null = null;
  const text = h("textarea", {
    name: "source",
    class: "code-input",
    rows: 14,
    spellcheck: false,
    placeholder: '//@version=5\nindicator("My script")\nplot(ta.sma(close, 14))',
    required: true,
  });
  const lang = h(
    "select",
    { name: "language" },
    ...LANGUAGES.map(([v, key]) => h("option", { value: v }, t(key))),
  );
  const detected = h("small", { class: "muted", "data-detected": "" });
  const update = () => {
    const found = detectLanguage(text.value, fileName);
    detected.dataset.detected = found;
    detected.textContent = text.value.trim()
      ? t("convert.detected", { language: t(`convert.lang.${found}`) })
      : "";
  };
  const file = h("input", {
    type: "file",
    accept: ".pine,.txt,.mq5,.mq4,.mqh",
    class: "visually-hidden",
  });
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    if (!f) return;
    fileName = f.name;
    text.value = await f.text();
    update();
  });
  text.addEventListener("input", () => {
    fileName = null;
    update();
  });
  const dialog = h(
    "dialog",
    { class: "dialog dialog-wide", "aria-labelledby": "import-title" },
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "import-title" }, t("convert.title")),
      h("p", { class: "muted" }, t("convert.help")),
      text,
      h(
        "div",
        { class: "import-lang" },
        h("label", { class: "field field-inline" }, t("convert.language"), lang),
        detected,
      ),
      h(
        "div",
        { class: "dialog-actions" },
        h(
          "button",
          { type: "button", class: "btn btn-ghost", onclick: () => file.click() },
          t("convert.openFile"),
        ),
        file,
        h("span", { class: "spacer" }),
        h("button", { class: "btn", value: "cancel", formnovalidate: true }, t("common.cancel")),
        h("button", { class: "btn btn-primary", value: "convert" }, t("convert.run")),
      ),
    ),
  );
  document.body.append(dialog);
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      const source = text.value;
      if (dialog.returnValue !== "convert" || !source.trim()) return resolve(null);
      const chosen = lang.value as ConvertLanguage | "auto";
      const language = chosen === "auto" ? detectLanguage(source, fileName) : chosen;
      resolve({ source, language, fileName });
    });
  });
}
