// "Your AI" lists: every paper bot with one switch and what it may still do (asks first, or runs by
// itself for so many days, with "Hold to renew" near and after the end), the outside apps the person
// connected, and older limits no bot uses. Turning a bot off pauses it: open positions keep their
// stops. Stopping for good is in the bot's own view (`session-view.ts`).
import { t } from "../../i18n";
import { pnlOf, type Mandate, type ServerSession } from "../../trader/auto-sessions";
import type { ConnectedApp } from "../../trader/connected-apps";
import { daysLeft, deciderName, limitOf, needsRenewal, RENEW_DAYS } from "../../trader/mandates";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { card } from "../portfolio/parts";
import { deciderOf, moneyOf, pnlCell } from "./parts";
import type { AutoData } from "./section";

export type SessionAction = "pause" | "resume" | "stop" | "renew";

export interface ListDeps {
  act: (id: string, action: SessionAction) => void;
  open: (id: string) => void;
  revoke: (m: Mandate) => void;
  disconnect: (a: ConnectedApp) => void;
}

/** What a bot may still do, in words. */
export function mayDo(s: ServerSession, mandates: Mandate[], now: number): string {
  if (s.level !== "A3") return t("auto.may.ask");
  const m = limitOf(s, mandates, now);
  return m ? t("auto.may.self", { n: daysLeft(m, now) }) : t("auto.may.ended");
}

export function renewButton(s: ServerSession, act: ListDeps["act"]): HTMLElement {
  const b = new HoldButton({
    label: t("auto.renew", { n: RENEW_DAYS }),
    className: "auto-renew",
    onFire: () => act(s.id, "renew"),
  });
  b.button.dataset.action = "renew";
  b.button.setAttribute("aria-label", t("auto.renewOne", { name: s.name, n: RENEW_DAYS }));
  return b.el;
}

/** A real-money bot is turned on by holding, under its gold label. */
function realOn(s: ServerSession, off: boolean, act: ListDeps["act"]): HTMLElement {
  const b = new HoldButton({
    label: t("auto.realOn"),
    ms: 1000,
    className: "auto-renew auto-real-on",
    onFire: () => act(s.id, "resume"),
  });
  b.setDisabled(off || s.unsigned);
  b.button.dataset.action = "resume";
  b.button.setAttribute("aria-label", t("auto.realOnOne", { name: s.name }));
  return b.el;
}

function onOff(s: ServerSession, off: boolean, act: ListDeps["act"]): HTMLElement {
  const on = s.state === "running";
  return h(
    "button",
    {
      type: "button",
      class: "auto-switch",
      role: "switch",
      "aria-checked": String(on),
      "aria-label": s.name,
      "data-action": on ? "pause" : "resume",
      disabled: !on && off,
      onclick: () => act(s.id, on ? "pause" : "resume"),
    },
    h("span", { class: "push-switch-knob", "aria-hidden": "true" }),
  );
}

function botRow(s: ServerSession, d: AutoData, now: number, deps: ListDeps): HTMLElement {
  const ended = s.level === "A3" && !limitOf(s, d.mandates, now);
  const journal = d.journals.get(s.id);
  return h(
    "li",
    { class: "auto-bot", "data-session": s.id, "data-state": s.state },
    h(
      "div",
      { class: "auto-bot-what" },
      h("button", { type: "button", class: "auto-link", onclick: () => deps.open(s.id) }, s.name),
      h(
        "div",
        { class: "muted" },
        `${t(deciderOf(s))} · ${s.symbol} · ${s.timeframe} `,
        s.money === "paper" ? "" : moneyOf(s),
      ),
      h(
        "div",
        { class: "auto-may", "data-ended": String(ended) },
        s.unsigned ? t("auto.unsigned") : mayDo(s, d.mandates, now),
      ),
      s.lastError && !ended ? h("div", { class: "auto-error" }, s.lastError) : "",
    ),
    pnlCell(journal ? pnlOf(journal) : null),
    s.money === "real" && s.state !== "running"
      ? realOn(s, d.automation.stopped || ended, deps.act)
      : onOff(s, d.automation.stopped || ended, deps.act),
    s.money !== "real" && needsRenewal(s, d.mandates, now) && !d.automation.stopped
      ? renewButton(s, deps.act)
      : "",
  );
}

/** The bots that can still run, running ones first. */
export const activeBots = (sessions: ServerSession[]): ServerSession[] =>
  sessions
    .filter((s) => s.state !== "stopped")
    .sort((a, b) => Number(b.state === "running") - Number(a.state === "running"));

export function botList(d: AutoData, now: number, deps: ListDeps): HTMLElement {
  return h(
    "ul",
    { class: "auto-bots" },
    ...activeBots(d.sessions).map((s) => botRow(s, d, now, deps)),
  );
}

/** Bots stopped for good, folded away. */
export function stoppedList(sessions: ServerSession[], deps: ListDeps): HTMLElement | null {
  const old = sessions.filter((s) => s.state === "stopped");
  if (!old.length) return null;
  return h(
    "details",
    { class: "auto-stopped" },
    h("summary", {}, t("auto.stopped.title", { n: old.length })),
    h(
      "ul",
      { class: "auto-bots" },
      ...old.map((s) =>
        h(
          "li",
          { "data-session": s.id, "data-state": s.state },
          h(
            "button",
            { type: "button", class: "auto-link", onclick: () => deps.open(s.id) },
            s.name,
          ),
          h("span", { class: "muted" }, ` · ${s.symbol} · ${s.timeframe}`),
        ),
      ),
    ),
  );
}

function takeBack(cls: string, name: string, note: string, label: string, fire: () => void) {
  const b = new HoldButton({ label, ms: 1000, className: `auto-off ${cls}`, onFire: fire });
  b.button.setAttribute("aria-label", `${label}: ${name}`);
  return h(
    "li",
    { class: "auto-bot" },
    h("div", { class: "auto-bot-what" }, h("strong", {}, name), h("div", { class: "muted" }, note)),
    b.el,
  );
}

/** Outside apps such as Claude; null when there are none. */
export function appsCard(apps: ConnectedApp[], deps: ListDeps): HTMLElement | null {
  if (!apps.length) return null;
  const c = card("auto-apps", t("auto.apps.title"));
  c.body.append(
    h(
      "ul",
      { class: "auto-bots" },
      ...apps.map((a) =>
        takeBack(
          "auto-disconnect",
          a.name,
          t(a.drafts ? "auto.apps.drafts" : "auto.apps.reads"),
          t("auto.apps.off"),
          () => deps.disconnect(a),
        ),
      ),
    ),
    h("p", { class: "pf-note muted" }, t("auto.apps.note")),
  );
  return c.el;
}

/** Older limits no bot uses any more; null when there are none. */
export function spareCard(spare: Mandate[], now: number, deps: ListDeps): HTMLElement | null {
  if (!spare.length) return null;
  const c = card("auto-spare", t("auto.spare.title"));
  c.body.append(
    h(
      "ul",
      { class: "auto-bots" },
      ...spare.map((m) =>
        takeBack(
          "auto-revoke",
          deciderName(m.decider),
          `${m.symbols.join(", ")} · ${t("auto.may.self", { n: daysLeft(m, now) })}`,
          t("auto.spare.off"),
          () => deps.revoke(m),
        ),
      ),
    ),
  );
  return c.el;
}
