// Contribute (`#node/contribute`): give a sentence in any language, judge others', and see which languages have
// how many. Works on a phone; it needs no machine.
import { getLang, t, type MessageKey } from "../../i18n";
import {
  codeFor,
  givePhrase,
  isOpen,
  languageChoices,
  languageName,
  rate,
  readPhrases,
  takeBack,
  toRate,
  type Answer,
  type Phrases,
} from "../../trader/phrases";
import { h } from "../dom";
import { card } from "../portfolio/parts";
import { LiveView } from "./live";

const ERRORS = [
  "consent_needed",
  "unknown_language",
  "bad_phrase",
  "personal",
  "known_phrase",
  "enough_today",
];
const errorText = (e: unknown): string => {
  const code = e instanceof Error ? e.message : "";
  return t(`give.err.${ERRORS.includes(code) ? code : "other"}` as MessageKey);
};
const field = (id: string, label: MessageKey, input: HTMLElement, note?: MessageKey) =>
  h(
    "div",
    { class: "give-field" },
    h("label", { for: id }, t(label)),
    input,
    note ? h("p", { class: "muted", id: `${id}-note` }, t(note)) : null,
  );
const tick = (id: string, label: MessageKey) => {
  const input = h("input", { type: "checkbox", id });
  return { input, el: h("label", { class: "give-tick", for: id }, input, t(label)) };
};

export class ContributeView extends LiveView<Phrases> {
  /** The forms stay as they are while the numbers below are read again. */
  private readonly forms = h("div", { class: "node-section" });
  private readonly language = h("input", {
    class: "ac-input",
    id: "give-lang",
    list: "give-langs",
    autocomplete: "off",
    value: languageName(getLang(), getLang()),
    "aria-describedby": "give-lang-note",
  });
  private points = 0;

  constructor() {
    super();
    this.forms.append(this.give(), this.check());
  }

  protected load(): Promise<Phrases> {
    return readPhrases();
  }

  protected draw(p: Phrases): (Node | null)[] {
    if (!isOpen(p)) return [h("p", { class: "node-stop", role: "status" }, t("give.closed"))];
    this.points = p.points.sentence;
    return [this.forms, this.mine(p), this.languages(p)];
  }

  private code(): string {
    return codeFor(this.language.value, getLang());
  }

  private give(): HTMLElement {
    const c = card("give-new", t("give.new"));
    const text = h("textarea", {
      class: "ac-input",
      id: "give-text",
      rows: 2,
      maxlength: 200,
      required: true,
      dir: "auto",
      placeholder: t("give.text.example"),
      "aria-describedby": "give-text-note",
    });
    const meant = h("input", { class: "ac-input", id: "give-meant", maxlength: 200 });
    const open = tick("give-open", "give.open");
    const consent = tick("give-consent", "give.consent");
    const said = h("p", { role: "status" });
    const send = (e: Event) => {
      e.preventDefault();
      if (!consent.input.checked) return void (said.textContent = t("give.err.consent_needed"));
      said.textContent = "";
      givePhrase({
        lang: this.code(),
        text: text.value,
        meant: meant.value,
        open: open.input.checked,
      }).then(
        (r) => {
          said.textContent = r.supported
            ? t("give.sent", { points: this.points })
            : t("give.sentNew");
          text.value = meant.value = "";
          void this.read();
        },
        (x: unknown) => (said.textContent = errorText(x)),
      );
    };
    c.body.append(
      h(
        "form",
        { class: "give-form", onsubmit: send },
        field("give-lang", "give.lang", this.language, "give.lang.note"),
        h(
          "datalist",
          { id: "give-langs" },
          ...languageChoices(getLang()).map((value) => h("option", { value })),
        ),
        field("give-text", "give.text", text, "give.private"),
        field("give-meant", "give.meant", meant),
        open.el,
        consent.el,
        h("button", { type: "submit", class: "btn btn-primary" }, t("give.send")),
        said,
      ),
    );
    return c.el;
  }

  private check(): HTMLElement {
    const c = card("give-rate", t("give.rate"));
    const box = h("div", { class: "give-form" });
    const start = h(
      "button",
      { type: "button", class: "btn", id: "give-start", onclick: () => void next([], true) },
      t("give.rate.start"),
    );
    const say = (key: string) => box.replaceChildren(h("p", { role: "status" }, key), start);
    const next = async (list: { id: string; text: string }[], ask = false): Promise<void> => {
      try {
        const [first, ...rest] = list.length || !ask ? list : await toRate(this.code());
        if (!first) return say(t("give.rate.none"));
        const answer = (a: Answer) =>
          h(
            "button",
            {
              type: "button",
              class: "btn",
              onclick: () =>
                void rate(first.id, a).then(
                  () => next(rest, true),
                  (e: unknown) => say(errorText(e)),
                ),
            },
            t(`give.rate.${a}`),
          );
        box.replaceChildren(
          h("p", {}, t("give.rate.note", { language: languageName(this.code(), getLang()) })),
          h("p", { class: "give-quote", dir: "auto", role: "status" }, first.text),
          h(
            "div",
            { class: "give-answers" },
            answer("natural"),
            answer("odd"),
            answer("not_this_language"),
          ),
        );
      } catch (e) {
        say(errorText(e));
      }
    };
    box.append(start);
    c.body.append(box);
    return c.el;
  }

  private mine(p: Phrases): HTMLElement | null {
    if (!p.mine.length) return null;
    const c = card("give-mine", t("give.mine"));
    c.body.append(
      h(
        "ul",
        { class: "give-list" },
        ...p.mine.map((m) =>
          h(
            "li",
            {},
            h("span", { dir: "auto" }, m.text),
            h("span", { class: "muted" }, t(`give.mine.${m.state}`)),
            h(
              "button",
              {
                type: "button",
                class: "btn",
                "aria-label": `${t("give.mine.back")}: ${m.text}`,
                onclick: () => void takeBack(m.id).finally(() => void this.read()),
              },
              t("give.mine.back"),
            ),
          ),
        ),
      ),
    );
    return c.el;
  }

  private languages(p: Phrases): HTMLElement | null {
    if (!p.languages.length) return null;
    const c = card("give-languages", t("give.langs"));
    const heads = ["give.lang", "give.langs.count", "give.langs.accepted", "give.langs.state"];
    const n = (x: number) => x.toLocaleString("en-US");
    c.body.append(
      h(
        "table",
        { class: "ac-table" },
        h(
          "thead",
          {},
          h("tr", {}, ...heads.map((k) => h("th", { scope: "col" }, t(k as MessageKey)))),
        ),
        h(
          "tbody",
          {},
          ...p.languages.map((l) =>
            h(
              "tr",
              {},
              h("td", {}, languageName(l.code, getLang())),
              h("td", {}, n(l.sentences)),
              h("td", {}, n(l.approved)),
              h(
                "td",
                {},
                t(`give.langs.${l.supported ? "supported" : l.ready ? "ready" : "kept"}`),
              ),
            ),
          ),
        ),
      ),
    );
    return c.el;
  }
}
