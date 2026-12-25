// Indicators on the chart (rows at the chart's top left): the file being edited, plus files the
// user pinned. Each row hides, shows its code beside the chart, pins (the edited file) or
// removes. Pinned files and their hidden state are remembered in localStorage.
import { t } from "../i18n";
import { isHosted } from "../run/hosted";
import { clear, h } from "./dom";

export interface Study {
  path: string;
  hidden: boolean;
  /** The file open in the editor and not pinned: it follows the editor. */
  live: boolean;
}

export interface StudyRow extends Study {
  title: string;
  /** Series names of this study as merged, for the values in its row. */
  series: string[];
  error?: string | null;
}

const KEY = "glot-studio.studies";

function load(): { path: string; hidden: boolean }[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((s) => typeof s?.path === "string") : [];
  } catch {
    return [];
  }
}

const ICONS: Record<string, string> = {
  eye: '<path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  eyeOff:
    '<path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><path d="M2.5 13.5l11-11"/>',
  code: '<path d="M5.5 3C4 3 4 4 4 5.5S3 8 2 8c1 0 2 .5 2 2.5S4 13 5.5 13M10.5 3C12 3 12 4 12 5.5S13 8 14 8c-1 0-2 .5-2 2.5s0 2.5-1.5 2.5"/>',
  pin: '<path d="M6 2.5h4l-.5 4 2 2v1h-7v-1l2-2zM8 9.5V14"/>',
  settings:
    '<path d="M2 5h7M13 5h1M2 11h1M7 11h7"/><circle cx="11" cy="5" r="2"/><circle cx="5" cy="11" r="2"/>',
  trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9"/>',
};

function icon(name: string): SVGSVGElement {
  const span = document.createElement("span");
  span.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return span.firstElementChild as SVGSVGElement;
}

export class StudiesView {
  readonly el = h("div", { class: "chart-studies" });
  private pinned = load();
  private liveHidden = false;
  private dismissed: string | null = null;
  private rows: StudyRow[] = [];
  private values = new Map<string, HTMLElement>();
  private watchers: (() => void)[] = [];
  /** Called when the set of studies or their visibility changes (the chart redraws). */
  onChange: () => void = () => undefined;
  /** Called by the code button. */
  onCode: (path: string) => void = () => undefined;

  /** The studies to draw, given the file open in the editor. */
  list(active: string | null, exists: (p: string) => boolean): Study[] {
    const out: Study[] = this.pinned
      .filter((s) => exists(s.path))
      .map((s) => ({ ...s, live: false }));
    if (active && active !== this.dismissed && !this.isPinned(active))
      out.push({ path: active, hidden: this.liveHidden, live: true });
    return out;
  }

  isPinned(path: string): boolean {
    return this.pinned.some((s) => s.path === path);
  }

  /** Adds a file to the chart (the "Add indicator" menu or the pin button). */
  pin(path: string): void {
    if (!this.isPinned(path)) this.pinned.push({ path, hidden: false });
    if (this.dismissed === path) this.dismissed = null;
    this.save();
  }

  /** Makes sure the open file is drawn: undoes Hide and Remove. */
  reveal(path: string): void {
    if (this.dismissed === path) this.dismissed = null;
    const s = this.pinned.find((p) => p.path === path);
    if (s) s.hidden = false;
    else this.liveHidden = false;
    this.save();
  }

  /** A pinned file has a new name. */
  renamed(from: string, to: string): void {
    if (this.dismissed === from) this.dismissed = to;
    const s = this.pinned.find((p) => p.path === from);
    if (!s) return;
    s.path = to;
    this.save();
  }

  /** Calls `fn` whenever files are added, removed, shown or hidden. */
  watch(fn: () => void): void {
    this.watchers.push(fn);
  }

  unpin(path: string): void {
    this.pinned = this.pinned.filter((p) => p.path !== path);
    this.save();
  }

  /** The editor opened or edited `path`: a removed live study comes back. */
  touched(path: string): void {
    if (this.dismissed !== path) return;
    this.dismissed = null;
    this.onChange();
  }

  /** The rows on the chart now, in drawing order. */
  get current(): readonly StudyRow[] {
    return this.rows;
  }

  toggle(row: StudyRow): void {
    if (row.live) this.liveHidden = !this.liveHidden;
    const s = this.pinned.find((p) => p.path === row.path);
    if (s) s.hidden = !s.hidden;
    this.save();
  }

  remove(row: StudyRow): void {
    if (row.live) this.dismissed = row.path;
    this.pinned = this.pinned.filter((p) => p.path !== row.path);
    this.save();
  }

  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.pinned));
    } catch {
      // storage unavailable: the choice lasts for this page only
    }
    this.onChange();
    for (const w of this.watchers) w();
  }

  /** Draws one row per study. */
  render(rows: StudyRow[]): void {
    this.rows = rows;
    this.values.clear();
    clear(this.el);
    for (const r of rows) this.el.append(this.row(r));
  }

  private row(r: StudyRow): HTMLElement {
    const btn = (name: string, label: string, run: () => void) => {
      const b = h("button", {
        type: "button",
        class: "study-btn",
        title: label,
        "aria-label": label,
      });
      b.append(icon(name));
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        run();
      });
      return b;
    };
    const values = h("span", { class: "study-values" });
    this.values.set(r.path, values);
    const el = h(
      "div",
      { class: "study-row", "data-path": r.path, "data-hidden": String(r.hidden) },
      h("span", { class: "study-title", title: r.path }, r.title),
      r.live ? h("span", { class: "study-live", title: t("studies.live") }, "●") : false,
      values,
      h(
        "span",
        { class: "study-actions" },
        btn(r.hidden ? "eyeOff" : "eye", t(r.hidden ? "studies.show" : "studies.hide"), () =>
          this.toggle(r),
        ),
        isHosted(r.path) // the code of a shared script is hidden: its page and inputs instead
          ? btn("settings", t("library.studySettings"), () => this.onCode(r.path))
          : btn("code", t("studies.code"), () => this.onCode(r.path)),
        r.live ? btn("pin", t("studies.pin"), () => this.pin(r.path)) : false,
        btn("trash", t("studies.remove"), () => this.remove(r)),
      ),
    );
    if (r.error) el.append(h("span", { class: "study-error", title: r.error }, "!"));
    return el;
  }

  /** Values of each study's lines on `bar` (the chart's hovered or last bar). */
  showValues(valueOf: (series: string) => string | null): void {
    for (const r of this.rows) {
      const el = this.values.get(r.path);
      if (!el) continue;
      el.textContent = r.hidden
        ? ""
        : r.series
            .map(valueOf)
            .filter((v) => v !== null)
            .join("  ");
    }
  }
}
