// One machine on the My machines page: how far it is, sharing with the network, and taking it off.
import { getLang, t, type MessageKey } from "../../i18n";
import {
  NIGHT,
  askReview,
  removeMachine,
  setShare,
  shareState,
  stageOf,
  whenOf,
  type Machine,
  type SharePatch,
  type When,
} from "../../trader/machines";
import { h } from "../dom";
import { HoldButton } from "../hold-button";

const ERRORS = [
  "bad_code",
  "early_full",
  "early_ended",
  "slow_down",
  "update_needed",
  "machine_too_small",
  "too_early",
];
export const errorText = (e: unknown): string => {
  const code = e instanceof Error ? e.message : "";
  return t(`mach.err.${ERRORS.includes(code) ? code : "other"}` as MessageKey);
};
export const clock = (ms: number): string =>
  new Date(ms).toLocaleString(getLang() === "vi" ? "vi-VN" : "en-US", {
    ...(Math.abs(Date.now() - ms) > 20 * 3_600_000 ? { day: "numeric", month: "numeric" } : {}),
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
const gb = (bytes: number): string => (bytes / 1e9).toFixed(1);

/** The state of a machine in words, with a bar while the AI downloads. */
export function stageNote(m: Machine): HTMLElement[] {
  const stage = stageOf(m);
  const { done, total } = m.setup ?? {};
  if (stage === "download" && total) {
    const bar = h("progress", {
      class: "mach-bar",
      max: total,
      value: done ?? 0,
      "aria-label": t("mach.progress", { name: m.name }),
    });
    return [bar, h("p", {}, t("mach.note.download", { done: gb(done ?? 0), total: gb(total) }))];
  }
  if (stage === "download") return [h("p", {}, t("mach.note.downloadStart"))];
  if (stage === "ready") {
    const tps = m.machine.chatTps;
    return tps ? [h("p", {}, t("mach.note.ready", { tps: Math.round(tps) }))] : [];
  }
  return [h("p", {}, t(`mach.note.${stage}`, { time: clock(m.lastSeenAt) }))];
}

function hourSelect(id: string, label: MessageKey, value: number, change: (h: number) => void) {
  const el = h(
    "select",
    { class: "ac-select", id },
    ...Array.from({ length: 24 }, (_, i) =>
      h("option", { value: i, selected: i === value }, `${String(i).padStart(2, "0")}:00`),
    ),
  );
  el.addEventListener("change", () => change(Number(el.value)));
  return h("div", { class: "mach-hour" }, h("label", { for: id }, t(label)), el);
}

const REASONS = [
  "wrong_answers",
  "numbers_dont_match",
  "same_answers",
  "unstable",
  "several_accounts",
];

/** A machine TradeGlot refused or stopped: why, and how to ask for another look. */
function refusal(m: Machine, act: (job: Promise<unknown>) => void): HTMLElement {
  const { reason, askAgainAt } = m.share.review!;
  const early = askAgainAt !== null && askAgainAt > Date.now();
  return h(
    "div",
    { class: "mach-refused" },
    h("p", {}, t(`mach.why.${REASONS.includes(reason ?? "") ? reason : "other"}` as MessageKey)),
    h("p", { class: "muted" }, t("mach.review.keep")),
    early
      ? h("p", { class: "muted" }, t("mach.review.later", { time: clock(askAgainAt) }))
      : h(
          "button",
          {
            type: "button",
            class: "btn",
            id: `mach-review-${m.id}`,
            onclick: () => act(askReview(m.id)),
          },
          t("mach.review.ask"),
        ),
  );
}

/** When the network may use the machine, what it does now, and a pause. */
function shareDetails(
  m: Machine,
  save: (p: SharePatch) => void,
  act: (job: Promise<unknown>) => void,
): HTMLElement {
  const s = m.share;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const when = whenOf(s);
  const hours = s.hours ?? { from: 20, to: 8, tz };
  const pick: Record<When, SharePatch> = {
    idle: { idleOnly: true, hours: null },
    night: { idleOnly: false, hours: { ...NIGHT, tz } },
    hours: { idleOnly: false, hours: { from: 20, to: 8, tz } },
  };
  const state = shareState(s, Date.now());
  const paused = state === "paused";
  const out = state === "refused" || state === "stopped";
  return h(
    "div",
    { class: "mach-share" },
    h(
      "fieldset",
      { class: "mach-when" },
      h("legend", {}, t("mach.share.when")),
      ...(["idle", "night", "hours"] as const).map((id) =>
        h(
          "label",
          {},
          h("input", {
            type: "radio",
            id: `mach-when-${m.id}-${id}`,
            name: `mach-when-${m.id}`,
            checked: id === when,
            onchange: () => save(pick[id]),
          }),
          t(`mach.when.${id}`),
        ),
      ),
    ),
    when === "hours"
      ? h(
          "div",
          { class: "mach-hours" },
          hourSelect(`mach-from-${m.id}`, "mach.when.from", hours.from, (from) =>
            save({ hours: { from, to: hours.to, tz } }),
          ),
          hourSelect(`mach-to-${m.id}`, "mach.when.to", hours.to, (to) =>
            save({ hours: { from: hours.from, to, tz } }),
          ),
        )
      : null,
    h(
      "div",
      { class: "mach-now" },
      h(
        "p",
        { role: "status" },
        t(`mach.share.${state}` as MessageKey, { time: clock(s.pausedUntil ?? 0) }),
      ),
      out || state === "waiting"
        ? null
        : h(
            "button",
            {
              type: "button",
              class: "btn",
              id: `mach-pause-${m.id}`,
              onclick: () => save({ pauseMinutes: paused ? 0 : 60 }),
            },
            t(paused ? "mach.share.resume" : "mach.share.pause"),
          ),
    ),
    out ? refusal(m, act) : null,
    s.improveOpen ? improveRow(m, save) : null,
  );
}

function switchRow(
  id: string,
  checked: boolean,
  words: [MessageKey, MessageKey],
  change: (on: boolean) => void,
): HTMLElement {
  const input = h("input", {
    type: "checkbox",
    role: "switch",
    class: "ac-switch",
    id,
    checked,
    "aria-describedby": `${id}-note`,
    onchange: () => change(input.checked),
  });
  return h(
    "div",
    { class: "ac-share-row" },
    input,
    h(
      "div",
      {},
      h("label", { for: id, class: "ac-share-name" }, t(words[0])),
      h("div", { id: `${id}-note`, class: "ac-share-note muted" }, t(words[1])),
    ),
  );
}
const improveRow = (m: Machine, save: (p: SharePatch) => void) =>
  switchRow(
    `mach-improve-${m.id}`,
    m.share.improve,
    ["mach.improve.name", "mach.improve.note"],
    (improve) => save({ improve }),
  );

const shareRow = (m: Machine, save: (p: SharePatch) => void) =>
  switchRow(`mach-share-${m.id}`, m.share.on, ["mach.share.name", "mach.share.note"], (on) =>
    save({ on }),
  );

export function machineCard(m: Machine, reload: () => void): HTMLElement {
  const stage = stageOf(m);
  const failed = h("p", { class: "ac-share-status", role: "status" });
  const act = (job: Promise<unknown>) =>
    void job.then(reload, (e: unknown) => {
      reload();
      failed.textContent = errorText(e);
    });
  const save = (p: SharePatch) => act(setShare(m.id, p));
  const title = `mach-${m.id}`;
  return h(
    "section",
    { class: "pf-card mach-card", "aria-labelledby": title, "data-stage": stage },
    h(
      "div",
      { class: "pf-card-head" },
      h("h3", { class: "pf-card-title", id: title }, m.name),
      h(
        "span",
        { class: "ac-badge", "data-state": stage === "ready" ? "linked" : "muted" },
        t(`mach.stage.${stage}`),
      ),
    ),
    h(
      "div",
      { class: "pf-card-body" },
      ...stageNote(m),
      // Sharing is offered once the AI on the machine works, and stays reachable to turn off.
      stage === "ready" || m.share.on ? shareRow(m, save) : null,
      m.share.on ? shareDetails(m, save, act) : null,
      failed,
      h(
        "details",
        { class: "mach-more" },
        h("summary", { id: `mach-more-${m.id}` }, t("mach.remove")),
        h("p", { class: "muted" }, t("mach.remove.note")),
        new HoldButton({
          label: t("mach.remove.hold"),
          onFire: () => act(removeMachine(m.id)),
        }).el,
      ),
    ),
  );
}
