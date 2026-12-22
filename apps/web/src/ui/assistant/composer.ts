// The chat's input row, laid out like Claude's: "+" on the left (picture, document, link, new
// conversation), the text box, then the mic and the round send button on the right. Attachments
// wait as chips above the row; while the mic listens a bar above the row shows it (mic.ts).
import { t } from "../../i18n";
import type { Attachment } from "../../trader/talk";
import { h } from "../dom";
import { icon } from "../layout";
import { Attachments } from "./attach";
import { micButton } from "./mic";

const PLUS = "M12 5v14M5 12h14";
const SEND = "M12 19V5M5 12l7-7 7 7";

export interface ComposerDeps {
  /** Sends the text with what is attached; names are shown in the person's message. */
  send: (text: string, attachments: Attachment[], names: string[]) => void;
  /** Starts a new conversation. */
  newChat: () => void;
  /** Shows a short note to the person (a refused file, a bad link). */
  note: (text: string) => void;
}

export class Composer {
  readonly el: HTMLElement;
  readonly input: HTMLInputElement;
  private readonly menu: HTMLElement;
  private readonly plus: HTMLButtonElement;
  private readonly files: Attachments;

  constructor(private readonly deps: ComposerDeps) {
    this.input = h("input", {
      class: "chat-input",
      type: "text",
      autocomplete: "off",
      spellcheck: "false",
      placeholder: t("assistant.placeholder"),
      "aria-label": t("assistant.inputLabel"),
    });
    this.files = new Attachments(deps.note);
    const status = h("div", { class: "mic-status", role: "status", hidden: true });
    this.plus = h(
      "button",
      {
        type: "button",
        class: "chat-plus",
        "aria-label": t("assistant.attach.open"),
        title: t("assistant.attach.open"),
        "aria-expanded": "false",
        "aria-haspopup": "menu",
      },
      icon(PLUS),
    ) as HTMLButtonElement;
    this.menu = this.buildMenu();
    this.plus.addEventListener("click", () => this.toggle());
    const send = h(
      "button",
      {
        type: "submit",
        class: "chat-send",
        "aria-label": t("assistant.send"),
        title: t("assistant.send"),
      },
      icon(SEND),
    );
    const form = h(
      "form",
      { class: "chat-form" },
      this.plus,
      this.input,
      micButton(this.input, () => {}, status),
      send,
    );
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      this.submit();
    });
    this.el = h("div", { class: "chat-composer" }, this.menu, status, this.files.chips, form);
  }

  private submit(): void {
    const text = this.input.value.trim();
    if (!this.files.count) {
      if (text) this.deps.send(text, [], []);
      return;
    }
    const { list, names } = this.files.take();
    this.deps.send(text || t("assistant.attach.defaultAsk"), list, names);
  }

  private toggle(open = this.menu.hidden): void {
    this.menu.hidden = !open;
    this.plus.setAttribute("aria-expanded", String(open));
  }

  private buildMenu(): HTMLElement {
    const item = (label: string, fn: () => void) => {
      const b = h("button", { type: "button", role: "menuitem", class: "chat-menu-item" }, label);
      b.addEventListener("click", () => {
        this.toggle(false);
        fn();
      });
      return b;
    };
    const url = h("input", {
      type: "url",
      class: "chat-menu-url",
      placeholder: "https://…",
      "aria-label": t("assistant.attach.linkLabel"),
    });
    const add = h("button", { type: "button", class: "btn" }, t("assistant.attach.addLink"));
    const addLink = () => {
      if (!this.files.link(url.value)) return this.deps.note(t("assistant.attach.badLink"));
      url.value = "";
      this.toggle(false);
    };
    add.addEventListener("click", addLink);
    url.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addLink();
      }
    });
    const menu = h(
      "div",
      { class: "chat-menu", role: "menu", hidden: true },
      item(t("assistant.attach.image"), () => this.files.pick("image")),
      item(t("assistant.attach.doc"), () => this.files.pick("doc")),
      h("div", { class: "chat-menu-link" }, url, add),
      item(t("assistant.attach.newChat"), () => this.deps.newChat()),
    );
    menu.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        this.toggle(false);
        this.plus.focus();
      }
    });
    return menu;
  }
}
