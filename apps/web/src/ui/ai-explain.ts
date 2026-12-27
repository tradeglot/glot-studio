// What the assistant's code does, in plain words, above its diff: the person compares it with what
// they asked for before accepting. The words come from the engine, which reads the code itself
// (`compile/explain`), so they stay right when the assistant describes its code wrongly.
import type { ExplainLine, ExplainResult } from "@glot-studio/engine-client";
import { t } from "../i18n";
import { h } from "./dom";

export function explainCard(x: ExplainResult): HTMLElement {
  const list = h("ul", { class: "ai-explain-lines" });
  list.append(...x.lines.map(item));
  return h(
    "details",
    { class: "ai-explain", open: "" },
    h("summary", {}, t("ai.explain.title")),
    h("p", { class: "muted" }, t("ai.explain.compare")),
    list,
    x.unread.length ? h("p", { class: "muted ai-explain-unread" }, t("ai.explain.unread")) : null,
  );
}

function item(l: ExplainLine): HTMLElement {
  const li = h("li", { "data-role": l.role });
  if (l.when.length === 0) li.append(...words(l.text));
  else {
    li.append(...words(l.text), ` ${t(l.when.length > 1 ? "ai.explain.all" : "ai.explain.when")} `);
    if (l.when.length === 1) li.append(...words(l.when[0]!));
    else li.append(sub("ai-explain-when", l.when));
  }
  if (l.details.length) li.append(sub("ai-explain-details", l.details));
  return li;
}

function sub(name: string, texts: string[]): HTMLElement {
  const ul = h("ul", { class: name });
  ul.append(
    ...texts.map((s) => {
      const li = h("li", {});
      li.append(...words(s));
      return li;
    }),
  );
  return ul;
}

/** Text with the pieces between backticks as code. */
function words(s: string): (Node | string)[] {
  return s.split("`").map((part, i) => (i % 2 ? h("code", {}, part) : part));
}
