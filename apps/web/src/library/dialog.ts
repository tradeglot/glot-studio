// The script library: ready-made examples, Explore, My scripts and Shared with me, a script's page
// and the publishing form. Lists are never ordered by performance. In the Developer role on a
// computer it is a pane in the editor's place, so the chart stays in view and in use; in the
// Trader role and on a phone it is a dialog over the page.
import { t } from "../i18n";
import { clear, h } from "../ui/dom";
import { explore, getScript, mine, username, type ScriptCard, type ScriptPage } from "./api";
import { scriptPage, type PageDeps } from "./page";
import { button, kindName, loading, problem, visibilityBadge, type Shell } from "./parts";
import { nameForm, publishForm } from "./publish";
import { savedView } from "./saved-view";
import { samplesView } from "./samples-view";

const TABS = ["samples", "explore", "own", "shared"] as const;
type Tab = (typeof TABS)[number];
const KINDS = ["all", "indicator", "strategy", "library"] as const;
const SORTS = ["new", "used", "name"] as const;

/** Where the library sits in the page, or null to show it as a dialog. */
export interface LibraryPane {
  host(): HTMLElement | null;
  /** The library took its place in the page, or left it. */
  onOpen(open: boolean): void;
}

export class LibraryDialog implements Shell {
  private body = h("div", { class: "library-body" });
  private back = button(t("library.back"), "library-back", () => undefined, "btn btn-small");
  private onBack: (() => void) | null = null;
  private tabs = TABS.map((id) =>
    h(
      "button",
      {
        type: "button",
        class: "library-tab",
        "data-tab": id,
        onclick: () => void this.openTab(id),
      },
      t(`library.tab.${id}`),
    ),
  );
  private tab: Tab = "samples";
  private query = { q: "", kind: "", sort: "new" };
  /** The newest view: an answer for an older one is dropped. */
  private turn = 0;
  private readonly dialog: HTMLDialogElement;

  /** Shown in the page, beside the chart, not over it. */
  private docked = false;

  constructor(
    private readonly deps: PageDeps,
    private readonly pane: LibraryPane,
  ) {
    this.back.addEventListener("click", () => this.onBack?.());
    this.dialog = h(
      "dialog",
      { class: "dialog dialog-library", "aria-labelledby": "library-title" },
      h(
        "header",
        { class: "library-head" },
        h("h2", { id: "library-title" }, t("library.title")),
        button(t("common.close"), "library-close", () => this.close(), "btn btn-small"),
      ),
      h(
        "nav",
        { class: "library-tabs", "aria-label": t("library.title") },
        this.back,
        ...this.tabs,
      ),
      this.body,
    );
    this.dialog.addEventListener("close", () => this.left());
    // A dialog in the page has no Escape of its own.
    this.dialog.addEventListener("keydown", (e) => {
      if (this.docked && e.key === "Escape") this.close();
    });
  }

  get isDocked(): boolean {
    return this.docked;
  }

  private present(): void {
    if (this.dialog.isConnected) return;
    const host = this.pane.host();
    this.docked = host !== null;
    this.dialog.classList.toggle("library-docked", this.docked);
    if (host) {
      host.append(this.dialog);
      this.dialog.show();
      this.pane.onOpen(true);
    } else {
      document.body.append(this.dialog);
      this.dialog.showModal();
    }
  }

  close(): void {
    this.dialog.close();
    this.left();
  }

  private left(): void {
    this.turn++;
    this.dialog.remove();
    if (!this.docked) return;
    this.docked = false;
    this.pane.onOpen(false);
  }

  show(view: Node, back?: () => void): void {
    this.present();
    this.onBack = back ?? null;
    this.back.hidden = !back;
    clear(this.body);
    this.body.append(view);
    this.body.scrollTop = 0;
  }

  /** Shows "Loading", then the view, unless the person has moved on. */
  private async load(make: () => Promise<Node>, back?: () => void): Promise<void> {
    const turn = ++this.turn;
    this.show(loading(), back);
    let view: Node;
    try {
      view = await make();
    } catch (e) {
      view = problem(e, this);
    }
    if (turn === this.turn) this.show(view, back);
  }

  private readonly toTab = () => void this.openTab(this.tab);

  async openTab(tab: Tab): Promise<void> {
    this.tab = tab;
    this.markTab(tab);
    if (tab === "samples") return this.load(() => samplesView(this, this.deps));
    if (tab === "explore") {
      this.turn++;
      return this.show(this.exploreView());
    }
    if (tab === "own") return this.showOwn();
    await this.load(async () => {
      const list = (await mine()).shared;
      const cards = h("ul", { class: "library-list" }, ...list.map((s) => this.card(s)));
      return list.length ? cards : h("p", { class: "muted" }, t("library.none.shared"));
    });
  }

  /** My scripts: the project's files at once, then what the person published. `at`: see `savedView`. */
  async showOwn(at?: string): Promise<void> {
    this.tab = "own";
    this.markTab("own");
    const turn = ++this.turn;
    const slot = h("div", {}, loading());
    const saved = savedView(this, this.deps, at);
    this.show(
      h(
        "div",
        {},
        saved,
        h("section", { class: "library-published" }, h("h3", {}, t("saved.published")), slot),
      ),
    );
    saved.querySelector("[aria-current]")?.scrollIntoView({ block: "center" });
    try {
      const { own } = await mine();
      if (turn !== this.turn) return;
      const cards = h("ul", { class: "library-list" }, ...own.map((s) => this.card(s)));
      const publish = button(
        t("library.publish.title"),
        "library-publish-new",
        () => void this.openPublish(),
        "btn btn-primary",
      );
      const none = h("p", { class: "muted" }, t("library.none.own"));
      slot.replaceChildren(own.length ? cards : none, publish);
    } catch (e) {
      if (turn === this.turn) slot.replaceChildren(problem(e, this));
    }
  }

  private markTab(tab: Tab | null): void {
    for (const b of this.tabs) {
      if (b.dataset.tab === tab) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    }
  }

  async openScript(owner: string, slug: string, note?: string): Promise<void> {
    this.markTab(null);
    await this.load(
      async () => scriptPage(await getScript(owner, slug), this, this.deps, note),
      this.toTab,
    );
  }

  async openPublish(update?: ScriptPage): Promise<void> {
    this.markTab(null);
    const back = update ? () => void this.openScript(update.owner, update.slug) : this.toTab;
    await this.load(async () => {
      const { name } = await username();
      return name
        ? publishForm(this.deps.ws, this, update)
        : nameForm(this, () => void this.openPublish(update));
    }, back);
  }

  private exploreView(): HTMLElement {
    const { query } = this;
    const search = h("input", { type: "search", name: "library-search", value: query.q });
    search.placeholder = t("library.search");
    search.setAttribute("aria-label", t("library.search"));
    const pick = (name: string, label: string, options: [string, string][], now: string) =>
      h(
        "select",
        { name, "aria-label": label },
        ...options.map(([v, text]) => h("option", { value: v, selected: v === now }, text)),
      );
    const kind = pick(
      "library-kind",
      t("library.kind"),
      KINDS.map((k) => [k === "all" ? "" : k, t(`library.kind.${k}`)]),
      query.kind,
    );
    const sort = pick(
      "library-sort",
      t("library.sort"),
      SORTS.map((s) => [s, t(`library.sort.${s}`)]),
      query.sort,
    );
    const results = h("div", { class: "library-results", "aria-live": "polite" });
    const fill = () => {
      Object.assign(query, { q: search.value.trim(), kind: kind.value, sort: sort.value });
      void this.fillExplore(results);
    };
    const form = h("form", { class: "library-filter", role: "search" }, search, kind, sort);
    let typing: ReturnType<typeof setTimeout> | undefined;
    search.addEventListener("input", () => {
      clearTimeout(typing);
      typing = setTimeout(fill, 300);
    });
    kind.addEventListener("change", fill);
    sort.addEventListener("change", fill);
    form.addEventListener("submit", (e) => (e.preventDefault(), fill()));
    fill();
    return h("div", {}, form, results);
  }

  private async fillExplore(host: HTMLElement): Promise<void> {
    const turn = ++this.turn;
    const list = h("ul", { class: "library-list" });
    host.replaceChildren(loading());
    const add = async (page: number) => {
      try {
        const r = await explore({ ...this.query, page });
        if (turn !== this.turn) return;
        list.append(...r.scripts.map((s) => this.card(s)));
        const more = button(t("library.more"), "library-more", () => {
          more.disabled = true;
          void add(page + 1);
        });
        const none = h("p", { class: "muted" }, t("library.none.explore"));
        host.replaceChildren(list.children.length ? list : none, r.more ? more : "");
      } catch (e) {
        if (turn === this.turn) host.replaceChildren(list, problem(e, this));
      }
    };
    await add(1);
  }

  private card(s: ScriptCard): HTMLElement {
    const off = s.status !== "active";
    const facts = [
      t("library.by", { owner: s.owner }),
      kindName(s.kind),
      t("library.uses", { count: s.uses.toLocaleString("en-US") }),
    ];
    return h(
      "li",
      {},
      h(
        "button",
        {
          type: "button",
          class: "library-card",
          "data-script": `${s.owner}/${s.slug}`,
          onclick: () => void this.openScript(s.owner, s.slug),
        },
        h(
          "span",
          { class: "library-card-title" },
          h("strong", {}, s.title),
          visibilityBadge(s),
          off
            ? h(
                "span",
                { class: "badge badge-off" },
                t(`library.status.${s.status as "withdrawn"}`),
              )
            : null,
        ),
        h("span", { class: "library-card-text" }, s.description),
        h("span", { class: "muted" }, facts.join(" · ")),
      ),
    );
  }
}
