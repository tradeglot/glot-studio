// The TradingView alerts panel in Add connection: make the secret address (shown once), copy it and a
// message template, see what became of recent alerts, and remove the address (1 s hold). An alert
// makes at most a draft on the paper account; the person approves it in Automation or the Inbox.
import { accountApi } from "../../account/api";
import { t, type MessageKey } from "../../i18n";
import {
  alertError,
  messageTemplate,
  parseAlertData,
  passphraseOk,
  type AlertData,
  type AlertEvent,
  type TemplateKind,
} from "../../trader/alert-source";
import { h } from "../dom";
import { HoldButton } from "../hold-button";

const PATH = "account/alert-source";
const HELP =
  "https://www.tradingview.com/support/solutions/43000529348-how-to-configure-webhook-alerts/";

const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });

function resultText(e: AlertEvent): string {
  if (e.state !== "refused") return t(`acct.alert.state.${e.state}`);
  const known = alertError(e.error);
  return known
    ? t(`acct.alert.err.${known}`)
    : t("acct.alert.err.other", { code: e.error ?? "refused" });
}

export class AlertPanel {
  readonly el = h("div", { class: "pf-card-body ac-venue-body ac-alerts" });
  private data: AlertData | null = null;
  /** The new address, kept only while this panel is open. */
  private url = "";
  private passphrase = "";
  private kind: TemplateKind = "alert";
  private readonly status = h("p", { class: "ac-result", role: "status" });

  constructor(private readonly changed: () => void) {
    this.el.append(h("p", { class: "muted" }, t("acct.loading")));
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.data = parseAlertData(await accountApi(PATH));
    } catch {
      this.data = null;
    }
    this.draw();
  }

  private say(key: MessageKey, tone: "ok" | "problem"): void {
    this.status.dataset.tone = tone;
    this.status.textContent = t(key);
  }

  private async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.say("share.copied", "ok");
    } catch {
      this.say("share.copyManually", "problem");
    }
  }

  private async create(passphrase: string, btn: HTMLButtonElement): Promise<void> {
    if (!passphraseOk(passphrase)) return this.say("acct.alert.passBad", "problem");
    btn.disabled = true;
    try {
      const r = await accountApi<{ url?: unknown }>(PATH, { method: "POST", body: { passphrase } });
      this.url = typeof r.url === "string" ? r.url : "";
      this.passphrase = passphrase;
      this.say("acct.alert.made", "ok");
      await this.load();
      this.changed();
    } catch {
      btn.disabled = false;
      this.say("acct.alert.failed", "problem");
    }
  }

  private async remove(): Promise<void> {
    try {
      await accountApi(PATH, { method: "DELETE" });
      this.url = "";
      this.passphrase = "";
      this.say("acct.alert.removed", "ok");
      await this.load();
      this.changed();
    } catch {
      this.say("acct.alert.failed", "problem");
    }
  }

  private draw(): void {
    if (!this.data) {
      this.el.replaceChildren(h("p", {}, t("acct.alert.off")));
      return;
    }
    const on = this.data.source !== null;
    this.el.replaceChildren(
      h("p", {}, t("acct.alert.text")),
      ...(this.url ? [this.addressBox()] : on ? [this.savedNote()] : []),
      ...(on ? [this.templateBox(), this.steps()] : []),
      this.createBox(on),
      this.status,
      ...(this.data.events.length || on ? [this.recent(this.data.events)] : []),
      ...(on ? [this.removeRow()] : []),
      h("p", { class: "pf-note muted" }, t("acct.alert.notAffiliated")),
    );
  }

  private copyRow(id: string, label: string, field: HTMLElement, value: () => string) {
    const btn = h(
      "button",
      {
        type: "button",
        class: "btn",
        "data-copy": id,
        "aria-label": t("acct.alert.copyFor", { what: label }),
        onclick: () => void this.copy(value()),
      },
      t("acct.alert.copy"),
    );
    return h(
      "div",
      { class: "ac-field" },
      h("label", { class: "ac-label", for: id }, label),
      field,
      h("div", {}, btn),
    );
  }

  private addressBox(): HTMLElement {
    const label = t("acct.alert.url");
    const input = h("input", { id: "ac-alert-url", class: "ac-input", readonly: true });
    input.value = this.url;
    return h(
      "div",
      { class: "ac-alert-new" },
      this.copyRow("ac-alert-url", label, input, () => this.url),
      h("p", { class: "ac-refuse" }, t("acct.alert.once")),
    );
  }

  private savedNote(): HTMLElement {
    const s = this.data!.source!;
    const last = s.lastAt
      ? t("acct.alert.last", { at: when(s.lastAt) })
      : t("acct.alert.lastNever");
    const pass = s.passphrase ? ` ${t("acct.alert.passOn")}` : "";
    return h("p", { class: "ac-alert-saved" }, `${t("acct.alert.saved")} ${last}${pass}`);
  }

  private templateBox(): HTMLElement {
    const area = h("textarea", {
      id: "ac-alert-message",
      class: "ac-input ac-alert-message",
      readonly: true,
      rows: 10,
      spellcheck: "false",
    });
    const fill = () => (area.value = messageTemplate(this.kind, this.passphrase));
    const pick = (kind: TemplateKind) => {
      const input = h("input", { type: "radio", name: "ac-alert-kind", value: kind });
      input.checked = kind === this.kind;
      input.addEventListener("change", () => {
        this.kind = kind;
        fill();
      });
      return h("label", {}, input, " ", t(`acct.alert.kind.${kind}`));
    };
    fill();
    const needPass = this.data!.source!.passphrase && !this.passphrase;
    return h(
      "div",
      { class: "ac-alert-template" },
      h(
        "fieldset",
        { class: "ac-alert-kinds" },
        h("legend", { class: "ac-label" }, t("acct.alert.kind")),
        pick("alert"),
        pick("strategy"),
      ),
      this.copyRow("ac-alert-message", t("acct.alert.message"), area, () => area.value),
      h("p", { class: "pf-note muted" }, t("acct.alert.messageNote")),
      needPass ? h("p", { class: "ac-refuse" }, t("acct.alert.addPass")) : null,
    );
  }

  private steps(): HTMLElement {
    const steps = ([1, 2, 3] as const).map((n) => h("li", {}, t(`acct.alert.step${n}`)));
    return h(
      "div",
      {},
      h("ol", { class: "ac-steps" }, ...steps),
      h("a", { href: HELP, target: "_blank", rel: "noopener noreferrer" }, t("acct.alert.help")),
    );
  }

  private createBox(on: boolean): HTMLElement {
    const input = h("input", {
      id: "ac-alert-pass",
      type: "text",
      class: "ac-input",
      autocomplete: "off",
      spellcheck: "false",
      maxlength: 64,
    });
    const btn = h(
      "button",
      { type: "button", class: on ? "btn ac-alert-create" : "btn btn-primary ac-alert-create" },
      t(on ? "acct.alert.replace" : "acct.alert.create"),
    );
    btn.addEventListener("click", () => void this.create(input.value, btn));
    const form = h(
      "div",
      { class: "ac-alert-form" },
      h(
        "div",
        { class: "ac-field" },
        h("label", { class: "ac-label", for: input.id }, t("acct.alert.pass")),
        input,
        h("p", { class: "pf-note muted" }, t("acct.alert.passNote")),
      ),
      on ? h("p", { class: "pf-note muted" }, t("acct.alert.replaceNote")) : null,
      h("div", {}, btn),
    );
    if (!on) return form;
    return h("details", {}, h("summary", {}, t("acct.alert.replace")), form);
  }

  private recent(events: readonly AlertEvent[]): HTMLElement {
    const rows = events.map((e) =>
      h(
        "li",
        { "data-alert": e.id, "data-state": e.state },
        h("span", { class: "ac-alert-result" }, resultText(e)),
        " ",
        h("time", { class: "muted num" }, when(e.at)),
        e.text ? h("div", { class: "ac-alert-text muted" }, e.text) : null,
      ),
    );
    return h(
      "section",
      { class: "ac-alert-recent", "aria-label": t("acct.alert.recent") },
      h("h4", { class: "ac-label" }, t("acct.alert.recent")),
      rows.length ? h("ul", {}, ...rows) : h("p", { class: "muted" }, t("acct.alert.recentNone")),
    );
  }

  private removeRow(): HTMLElement {
    const remove = new HoldButton({
      label: t("acct.alert.remove"),
      ms: 1000,
      className: "btn ac-remove ac-alert-remove",
      onFire: () => void this.remove(),
    });
    return h("div", {}, remove.el);
  }
}
