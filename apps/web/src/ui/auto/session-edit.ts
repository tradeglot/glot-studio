// "Change this bot": the numbers TradeGlot ID lets a running or paused bot change (`PUT
// /account/paper/sessions/:id`): name, risk, open orders, stop, target, time frame, and the two averages
// of the built-in rule. A dialog, so the list behind it can refresh. The change counts from the next
// candle; open positions keep the stop and target they have.
import { t, type MessageKey } from "../../i18n";
import type { ServerSession } from "../../trader/auto-sessions";
import { editBody, timeframesOf } from "../../trader/session-edit";
import { h } from "../dom";

/** Opens the dialog; `save` resolves to a refusal in words, or null once saved. */
export function editSession(
  s: ServerSession,
  save: (body: Record<string, unknown>) => Promise<string | null>,
): void {
  const rule = s.config.rule as { fast?: number; slow?: number } | undefined;
  const text = (v: unknown) => (typeof v === "number" || typeof v === "string" ? String(v) : "");
  const input = (name: string, value: unknown) =>
    h("input", { class: "alerts-input", name, value: text(value), autocomplete: "off" });
  const f = {
    name: input("name", s.name),
    riskPct: input("riskPct", s.config.riskPct),
    maxPositions: input("maxPositions", s.config.maxPositions),
    stopPct: input("stopPct", s.config.stopPct),
    targetPct: input("targetPct", s.config.targetPct),
    fast: input("fast", rule?.fast),
    slow: input("slow", rule?.slow),
  };
  const tf = h(
    "select",
    { class: "alerts-input", name: "timeframe" },
    ...timeframesOf(s).map((x) => h("option", { value: x, selected: x === s.timeframe }, x)),
  );
  const field = (label: MessageKey, el: HTMLElement, hint = "") =>
    h(
      "label",
      { class: "alerts-field" },
      h("span", { class: "alerts-label" }, t(label)),
      el,
      hint ? h("span", { class: "auto-hint muted" }, hint) : "",
    );
  const problem = h("p", { class: "alerts-problem", role: "alert" });
  const submit = h("button", { type: "submit", class: "btn btn-primary" }, t("auto.edit.save"));
  const form = h(
    "form",
    { class: "auto-form", novalidate: true },
    h("h2", { id: "auto-edit-title" }, t("auto.edit.title", { name: s.name })),
    h("p", { class: "pf-note muted" }, t("auto.edit.note")),
    h(
      "div",
      { class: "auto-grid" },
      field("auto.form.name", f.name),
      field("auto.form.timeframe", tf),
      field("auto.form.risk", f.riskPct, "%"),
      field("auto.form.maxOpen", f.maxPositions),
      field("auto.form.stop", f.stopPct, "%"),
      field("auto.form.target", f.targetPct, t("auto.form.optional")),
      ...(rule ? [field("auto.form.fast", f.fast), field("auto.form.slow", f.slow)] : []),
    ),
    problem,
    h(
      "div",
      { class: "auto-form-buttons" },
      h(
        "button",
        { type: "button", class: "btn btn-ghost", onclick: () => dialog.close() },
        t("auto.edit.cancel"),
      ),
      submit,
    ),
  );
  const dialog = h(
    "dialog",
    { class: "dialog auto-edit", "aria-labelledby": "auto-edit-title" },
    form,
  );
  const send = async () => {
    const r = editBody(s, {
      name: f.name.value,
      timeframe: tf.value,
      riskPct: f.riskPct.value,
      maxPositions: f.maxPositions.value,
      stopPct: f.stopPct.value,
      targetPct: f.targetPct.value,
      fast: f.fast.value,
      slow: f.slow.value,
    });
    if ("problem" in r) {
      problem.textContent = t(`auto.problem.${r.problem}` as MessageKey);
      return;
    }
    if (!Object.keys(r.body).length) return dialog.close();
    submit.disabled = true;
    const refused = await save(r.body);
    submit.disabled = false;
    if (refused) problem.textContent = refused;
    else dialog.close();
  };
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void send();
  });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  f.name.focus();
}
