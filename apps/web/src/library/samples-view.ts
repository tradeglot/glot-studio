// The library's first tab: ready-made examples to put on the chart or open in the editor.
import { t } from "../i18n";
import { h } from "../ui/dom";
import type { PageDeps } from "./page";
import { button, kindName, StatusLine, type Shell } from "./parts";
import {
  addSample,
  findSamples,
  LEVELS,
  levelName,
  loadSamples,
  sampleText,
  type Sample,
} from "./samples";

/** Lessons and guides stay on the website, in the person's language. */
const lessonsUrl = () => t("library.samples.lessonsUrl");

export async function samplesView(shell: Shell, deps: PageDeps): Promise<HTMLElement> {
  const all = await loadSamples();
  const status = new StatusLine(shell);
  const list = h("ul", { class: "library-list library-samples" });
  const none = h("p", { class: "muted", hidden: true }, t("library.samples.none"));
  const search = h("input", { type: "search", name: "sample-search" });
  search.placeholder = t("library.samples.search");
  search.setAttribute("aria-label", t("library.samples.search"));
  const kind = h(
    "select",
    { name: "sample-kind", "aria-label": t("library.kind") },
    h("option", { value: "" }, t("library.kind.all")),
    ...(["indicator", "strategy", "expert"] as const).map((k) =>
      h("option", { value: k }, kindName(k)),
    ),
  );
  const level = h(
    "select",
    { name: "sample-level", "aria-label": t("library.level") },
    h("option", { value: "" }, t("library.level.all")),
    ...LEVELS.map((l) => h("option", { value: l }, levelName(l))),
  );
  const fill = () => {
    const found = findSamples(all, { q: search.value, kind: kind.value, level: level.value });
    list.replaceChildren(...found.map((s) => card(s, shell, deps, status)));
    none.hidden = found.length > 0;
  };
  search.addEventListener("input", fill);
  kind.addEventListener("change", fill);
  level.addEventListener("change", fill);
  const form = h("form", { class: "library-filter", role: "search" }, search, kind, level);
  form.addEventListener("submit", (e) => e.preventDefault());
  fill();
  return h(
    "div",
    {},
    form,
    status.el,
    list,
    none,
    h(
      "p",
      { class: "muted library-risk" },
      `${t("library.samples.note")} `,
      h(
        "a",
        { href: lessonsUrl(), target: "_blank", rel: "noopener" },
        t("library.samples.lessons"),
      ),
    ),
  );
}

function card(s: Sample, shell: Shell, deps: PageDeps, status: StatusLine): HTMLElement {
  const { ws, chart, watch } = deps;
  const { name, text } = sampleText(s);
  const open = button(
    t("library.samples.open"),
    "sample-open",
    () =>
      void status.run(open, async () => {
        await addSample(ws, s, true);
        shell.close();
      }),
    "btn btn-small",
  );
  // A strategy or expert needs a backtest with costs, so it opens in the editor instead.
  const add =
    s.kind === "indicator"
      ? button(
          t("library.add"),
          "sample-add",
          () =>
            void status.run(add!, async () => {
              const path = await addSample(ws, s, false);
              watch(path);
              if (!chart.studies.isPinned(path)) chart.studies.pin(path);
              return t("library.samples.added", { name });
            }),
          "btn btn-small sample-add",
        )
      : null;
  return h(
    "li",
    { class: "library-sample", "data-sample": s.slug },
    h(
      "div",
      { class: "library-sample-main" },
      h("strong", {}, name),
      h("span", { class: "library-sample-text" }, text),
      h("span", { class: "muted" }, `${kindName(s.kind)} · ${levelName(s.level)}`),
    ),
    h("div", { class: "library-sample-actions" }, add, open),
  );
}
