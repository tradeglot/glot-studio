// The sheet that adds an indicator: a sample, or the person's own Glot code (checked first).
import { studyTitle } from "@glot-studio/run";
import type { T } from "../i18n";
import { SAMPLES } from "../indicators";
import type { SavedIndicator } from "../storage";
import { h } from "./dom";
import type { Model } from "./model";

export function addView(model: Model, t: T, close: () => void, edit?: SavedIndicator): HTMLElement {
  const problem = h("p", { class: "problem", role: "alert", hidden: true });
  const code = h("textarea", {
    id: "code",
    rows: "12",
    spellcheck: "false",
    placeholder:
      'glot 0.3\n\nindicator "My average" (overlay = true)\n\nplot(ta.sma(close, 20), "sma")',
  });
  code.value = edit?.source ?? "";
  const saveButton = h(
    "button",
    { type: "submit", class: "primary" },
    t(edit ? "add.update" : "add.save"),
  );
  const form = h(
    "form",
    { class: "stack" },
    h("label", { for: "code" }, t("add.code")),
    code,
    h("p", { class: "muted" }, t("add.ownHint")),
    problem,
    saveButton,
  );
  const fail = (text: string) => {
    problem.textContent = text;
    problem.hidden = false;
  };
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void (async () => {
      problem.hidden = true;
      const source = code.value.trim();
      if (!source) return fail(t("add.empty"));
      if (/^\s*(strategy|expert|library)\s+"/m.test(source)) return fail(t("add.notIndicator"));
      saveButton.disabled = true;
      try {
        const [first] = await model.checkCode(source);
        if (first)
          return fail(t("add.error", { line: first.range.startLine, message: first.message }));
        const entry: SavedIndicator = {
          id: edit?.id ?? crypto.randomUUID(),
          source,
          sample: false,
          on: true,
        };
        const rest = model.saved.indicators.filter((i) => i.id !== entry.id);
        model.setIndicators([...rest, entry]);
        close();
      } catch (err) {
        fail(err instanceof Error ? err.message : String(err));
      } finally {
        saveButton.disabled = false;
      }
    })();
  });

  const samples = SAMPLES.map((s) => {
    const has = () => model.saved.indicators.some((i) => i.id === s.id);
    const button = h("button", {
      type: "button",
      class: "small",
      "aria-label": `${t("chart.add")}: ${s.title}`,
      onclick: () => {
        model.setIndicators([
          ...model.saved.indicators,
          { id: s.id, source: "", sample: true, on: true },
        ]);
        close();
      },
    });
    button.disabled = has();
    button.textContent = t(has() ? "add.added" : "chart.add");
    return h(
      "li",
      { class: "card" },
      h("div", { class: "row" }, h("strong", {}, studyTitle(s.id, s.source)), button),
      h("p", { class: "muted", lang: "en" }, s.about),
    );
  });
  return h(
    "div",
    { class: "view" },
    h("h2", {}, t("add.own")),
    form,
    !edit && h("h2", {}, t("add.samples")),
    !edit && h("ul", { class: "cards" }, ...samples),
  );
}
