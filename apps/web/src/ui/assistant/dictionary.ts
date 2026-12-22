// Assistant dictionary (C14, DT10 right): every word the assistant reads, with its meaning and
// layer. The person adds, edits and deletes only their own words; Vietnamese and trading words are
// shared and reviewed by TradeGlot. Signed in, words live in TradeGlot ID; else in this browser.
import { t, type MessageKey } from "../../i18n";
import {
  SAVABLE_ACTIONS,
  checkWord,
  type Lexicon,
  type Word,
  type WordKind,
} from "../../trader/lexicon";
import { clear, h } from "../dom";

/** A word's meaning in words: the symbol, or the action's name. */
export function meaningText(w: Pick<Word, "kind" | "meaning">): string {
  return w.kind === "symbol" ? w.meaning : t(`assistant.action.${w.meaning}` as MessageKey);
}

export const layerText = (w: Word): string => t(`assistant.layer.${w.layer}` as MessageKey);

export class DictionaryView {
  readonly el: HTMLElement;
  private readonly body = h("tbody");
  private readonly editor = h("form", { class: "dict-editor", hidden: true });
  private readonly note = h("p", { class: "dict-note muted" });

  constructor(private readonly lexicon: Lexicon) {
    const add = h(
      "button",
      { type: "button", class: "btn btn-small dict-add", onclick: () => this.edit(null) },
      t("assistant.dict.add"),
    );
    const head = (key: MessageKey) => h("th", { scope: "col" }, t(key));
    this.el = h(
      "div",
      { class: "dict-panel" },
      h(
        "div",
        { class: "assistant-card-head" },
        h("h3", { class: "assistant-card-title" }, t("assistant.dict.title")),
        add,
      ),
      this.note,
      this.editor,
      h(
        "div",
        {
          class: "dict-scroll",
          tabindex: "0",
          role: "region",
          "aria-label": t("assistant.dict.title"),
        },
        h(
          "table",
          { class: "dict-table" },
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              head("assistant.dict.word"),
              head("assistant.dict.meaning"),
              head("assistant.dict.layer"),
              h(
                "th",
                { scope: "col" },
                h("span", { class: "sr-only" }, t("assistant.dict.actions")),
              ),
            ),
          ),
          this.body,
        ),
      ),
      h("p", { class: "dict-footer muted" }, t("assistant.dict.footer")),
    );
    lexicon.subscribe(() => this.render());
    this.render();
  }

  private render(): void {
    this.note.textContent = this.lexicon.signedIn ? "" : t("assistant.dict.signedOut");
    this.note.hidden = this.lexicon.signedIn;
    clear(this.body);
    for (const w of this.lexicon.all()) this.body.append(this.row(w));
  }

  private row(w: Word): HTMLElement {
    const own = w.layer === "yours";
    const cell = own
      ? h(
          "td",
          {},
          h(
            "div",
            { class: "dict-own" },
            h(
              "button",
              { type: "button", class: "btn btn-small", onclick: () => this.edit(w) },
              t("assistant.dict.edit"),
            ),
            h(
              "button",
              {
                type: "button",
                class: "btn btn-small btn-ghost dict-delete",
                "aria-label": t("assistant.dict.deleteWord", { word: w.word }),
                onclick: () => void this.remove(w.word),
              },
              t("assistant.dict.delete"),
            ),
          ),
        )
      : h("td", { class: "muted" }, t("assistant.dict.shared"));
    return h(
      "tr",
      { "data-layer": w.layer, "data-word": w.word },
      h("td", {}, `"${w.word}"`),
      h("td", {}, meaningText(w)),
      h("td", {}, h("span", { class: "layer-badge", "data-layer": w.layer }, layerText(w))),
      cell,
    );
  }

  private async remove(word: string): Promise<void> {
    try {
      await this.lexicon.remove(word);
    } catch {
      this.note.hidden = false;
      this.note.textContent = t("assistant.dict.failed");
    }
  }

  /** Opens the row editor, empty or for one of the person's words. */
  private edit(w: Word | null): void {
    const word = h("input", {
      name: "word",
      class: "dict-input",
      maxlength: "40",
      "aria-label": t("assistant.dict.word"),
      value: w?.word ?? "",
    });
    const kind = h(
      "select",
      { name: "kind", class: "dict-input", "aria-label": t("assistant.dict.kind") },
      h("option", { value: "symbol" }, t("assistant.dict.kind.symbol")),
      h("option", { value: "action" }, t("assistant.dict.kind.action")),
    );
    kind.value = w?.kind ?? "symbol";
    const symbol = h("input", {
      name: "symbol",
      class: "dict-input",
      placeholder: "XAUUSD",
      "aria-label": t("assistant.dict.meaning"),
      value: w?.kind === "symbol" ? w.meaning : "",
    });
    const action = h(
      "select",
      { name: "action", class: "dict-input", "aria-label": t("assistant.dict.meaning") },
      ...SAVABLE_ACTIONS.map((a) =>
        h("option", { value: a }, meaningText({ kind: "action", meaning: a })),
      ),
    );
    if (w?.kind === "action") action.value = w.meaning;
    const error = h("span", { class: "dict-error", role: "alert" });
    const sync = () => {
      symbol.hidden = kind.value !== "symbol";
      action.hidden = kind.value !== "action";
    };
    kind.addEventListener("change", sync);
    sync();
    const cancel = h(
      "button",
      { type: "button", class: "btn btn-small btn-ghost", onclick: () => this.closeEditor() },
      t("assistant.dict.cancel"),
    );
    clear(this.editor);
    this.editor.append(
      word,
      kind,
      symbol,
      action,
      h("button", { type: "submit", class: "btn btn-small btn-primary" }, t("assistant.dict.save")),
      cancel,
      error,
    );
    this.editor.onsubmit = (e) => {
      e.preventDefault();
      const k = kind.value as WordKind;
      const meaning = k === "symbol" ? symbol.value.trim().toUpperCase() : action.value;
      const bad = checkWord(word.value, k, meaning);
      if (bad) {
        error.textContent = t(`assistant.dict.bad.${bad}` as MessageKey);
        return;
      }
      void this.save(w, word.value, k, meaning, error);
    };
    this.editor.hidden = false;
    word.focus();
  }

  private async save(
    old: Word | null,
    word: string,
    kind: WordKind,
    meaning: string,
    error: HTMLElement,
  ): Promise<void> {
    try {
      const saved = await this.lexicon.add(word, kind, meaning);
      if (old && old.word !== saved.word) await this.lexicon.remove(old.word);
      this.closeEditor();
    } catch {
      error.textContent = t("assistant.dict.failed");
    }
  }

  private closeEditor(): void {
    this.editor.hidden = true;
    clear(this.editor);
  }
}
