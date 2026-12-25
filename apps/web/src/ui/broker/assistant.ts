// Broker demo, assistant column: written answers over the sample data (no model is called). It
// explains and drafts; a person presses Send, and in the demo sending only writes the audit log.
import { CLIENTS, EXPOSURE } from "../../broker/data";
import { net, type BrokerDemo } from "../../broker/model";
import { t } from "../../i18n";
import { h } from "../dom";
import { button, note, signed } from "./parts";
import type { BrokerSection } from "./sections";

export type AssistantAsk =
  { kind: "why" } | { kind: "day" } | { kind: "notice"; accounts: readonly string[] };

export interface Assistant {
  root: HTMLElement;
  ask: (what: AssistantAsk) => void;
}

export function mountAssistant(
  demo: BrokerDemo,
  go: (section: BrokerSection, view?: string) => void,
  close: () => void,
): Assistant {
  const log = h("div", {
    class: "bk-chat",
    role: "log",
    tabindex: "0",
    "aria-label": t("broker.ai.title"),
  });

  function say(question: string, ...answer: (Node | string)[]): void {
    const reply = h("div", { class: "bk-answer" }, ...answer);
    log.append(h("div", { class: "bk-question" }, question), reply);
    log.scrollTop = log.scrollHeight;
  }

  function why(): void {
    const gold = EXPOSURE[0]!;
    say(
      t("broker.ai.why"),
      h("p", {}, t("broker.ai.why.answer", { net: signed(net(gold), 1) })),
      button(t("broker.todo.openRisk"), () => go("risk")),
    );
  }

  function day(): void {
    say(
      t("broker.ai.day"),
      h(
        "p",
        {},
        t("broker.ai.day.answer", {
          calls: demo.marginCalls().length,
          breaches: demo.breaches().length,
          pending: CLIENTS.filter((c) => c.verified === "pending").length,
        }),
      ),
      button(t("broker.compliance.open"), () => go("reports")),
    );
  }

  function draft(account: string): HTMLElement {
    const level = CLIENTS.find((c) => c.account === account)?.margin ?? 0;
    const text = h(
      "textarea",
      {
        class: "bk-input",
        rows: "6",
        "aria-label": t("broker.notice.label", { account }),
      },
      t("broker.notice.body", { account, level }),
    );
    const done = h("div", {});
    const send = button(
      t("broker.notice.send"),
      () => {
        text.readOnly = true;
        send.remove();
        done.append(note(t("broker.notice.sent")));
        demo.notice(account);
      },
      { "data-send": account },
    );
    send.classList.add("btn-primary");
    return h(
      "div",
      { class: "bk-draft" },
      h("b", {}, t("broker.notice.label", { account })),
      text,
      send,
      done,
    );
  }

  function notice(accounts: readonly string[]): void {
    const question = t("broker.ai.notice");
    if (!accounts.length) return say(question, h("p", {}, t("broker.ai.notice.none")));
    say(question, h("p", {}, t("broker.ai.notice.answer")), ...accounts.map(draft));
  }

  function ask(what: AssistantAsk): void {
    if (what.kind === "why") why();
    else if (what.kind === "day") day();
    else notice(what.accounts);
  }

  const root = h(
    "aside",
    { class: "bk-assistant", id: "bk-assistant", "aria-label": t("broker.ai.title") },
    h(
      "div",
      { class: "bk-card-head" },
      h("h3", {}, t("broker.ai.title")),
      h("span", { class: "bk-pill" }, t("broker.ai.mode")),
      h(
        "button",
        {
          type: "button",
          class: "btn btn-small",
          "data-action": "broker-assistant-close",
          "aria-label": t("broker.ai.close"),
          onclick: close,
        },
        "×",
      ),
    ),
    log,
    h(
      "div",
      { class: "bk-asks" },
      button(t("broker.ai.why"), why),
      button(t("broker.ai.notice"), () => notice(demo.marginCalls().map((c) => c.account))),
      button(t("broker.ai.day"), day),
    ),
    note(t("broker.ai.note")),
  );
  why();
  return { root, ask };
}
