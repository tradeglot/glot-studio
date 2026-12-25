// The library's first tab: ready-made examples to put on the chart or open in the editor.
import { t } from "../i18n";
import { h } from "../ui/dom";
import { icon } from "../ui/layout";
import type { PageDeps } from "./page";
import { button, kindName, StatusLine, type Shell } from "./parts";
import {
  addSample,
  findSamples,
  LEVELS,
  levelName,
  loadSamples,
  sampleInputs,
  sampleNotes,
  sampleText,
  type Sample,
} from "./samples";

/** The letter i in a circle. */
const INFO = "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 11v5M12 7.75v.01";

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
  // Back shows the same list again, with the search and the place in it as they were.
  const details = (s: Sample) => {
    const top = view.parentElement?.scrollTop ?? 0;
    const page = detailsPage(s, shell, deps);
    shell.show(page, () => {
      shell.show(view);
      if (view.parentElement) view.parentElement.scrollTop = top;
      list
        .querySelector<HTMLElement>(`[data-sample="${s.slug}"] .sample-info`)
        ?.focus({ preventScroll: true });
    });
    page.querySelector("h3")?.focus({ preventScroll: true });
  };
  const fill = () => {
    const found = findSamples(all, { q: search.value, kind: kind.value, level: level.value });
    list.replaceChildren(...found.map((s) => card(s, shell, deps, status, () => details(s))));
    none.hidden = found.length > 0;
  };
  search.addEventListener("input", fill);
  kind.addEventListener("change", fill);
  level.addEventListener("change", fill);
  const form = h("form", { class: "library-filter", role: "search" }, search, kind, level);
  form.addEventListener("submit", (e) => e.preventDefault());
  fill();
  const view = h(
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
  return view;
}

/** The buttons that put an example to use; the list and the details page both have them. */
function actions(s: Sample, shell: Shell, deps: PageDeps, status: StatusLine) {
  const { ws, chart, watch } = deps;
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
  if (s.kind !== "indicator") return { add: null, open };
  const add = button(
    t("library.add"),
    "sample-add",
    () =>
      void status.run(add, async () => {
        const path = await addSample(ws, s, false);
        watch(path);
        if (!chart.studies.isPinned(path)) chart.studies.pin(path);
        return t("library.samples.added", { name: sampleText(s).name });
      }),
    "btn btn-small sample-add",
  );
  return { add, open };
}

const facts = (s: Sample) =>
  h("span", { class: "muted" }, `${kindName(s.kind)} · ${levelName(s.level)}`);

function card(
  s: Sample,
  shell: Shell,
  deps: PageDeps,
  status: StatusLine,
  details: () => void,
): HTMLElement {
  const { name, text } = sampleText(s);
  const { add, open } = actions(s, shell, deps, status);
  const label = t("library.samples.details", { name });
  const info = h(
    "button",
    {
      type: "button",
      class: "sample-info",
      "data-action": "sample-details",
      title: label,
      "aria-label": label,
      onclick: details,
    },
    icon(INFO),
  );
  return h(
    "li",
    { class: "library-sample", "data-sample": s.slug },
    h(
      "div",
      { class: "library-sample-main" },
      h("strong", {}, name),
      h("span", { class: "library-sample-text" }, text),
      facts(s),
    ),
    info,
    h("div", { class: "library-sample-actions" }, add, open),
  );
}

/** One example explained: how it works, how to read it, what to watch for and its settings. */
function detailsPage(s: Sample, shell: Shell, deps: PageDeps): HTMLElement {
  const status = new StatusLine(shell);
  const { name, text } = sampleText(s);
  const notes = sampleNotes(s);
  const inputs = sampleInputs(s.source);
  const { add, open } = actions(s, shell, deps, status);
  const heading = h("h3", { tabindex: -1 }, name);
  return h(
    "article",
    { class: "library-page sample-page", "data-sample": s.slug },
    h("header", { class: "library-page-head" }, heading, facts(s), h("p", {}, text)),
    h("div", { class: "library-actions" }, add, open),
    status.el,
    ...(["how", "read", "limits"] as const).flatMap((k) => [
      h("h4", {}, t(`library.samples.${k}`)),
      h("p", {}, notes[k]),
    ]),
    inputs.length ? h("h4", {}, t("library.samples.inputs")) : null,
    inputs.length
      ? h(
          "dl",
          { class: "sample-inputs" },
          ...inputs.map((i) => h("div", {}, h("dt", {}, i.title), h("dd", {}, i.value))),
        )
      : null,
    h(
      "p",
      { class: "muted library-risk" },
      `${t("library.samples.note")} `,
      h(
        "a",
        { href: `${lessonsUrl()}scripts/${s.slug}/`, target: "_blank", rel: "noopener" },
        t("library.samples.picture"),
      ),
    ),
  );
}
