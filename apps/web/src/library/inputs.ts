// The form in front of a hosted run: the script's inputs and, for a strategy, the account and its
// costs, which every backtest has to state.
import type { DataProfile } from "@glot-studio/engine-client";
import { t } from "../i18n";
import type { HostedStudy } from "../run/hosted";
import { h } from "../ui/dom";
import type { InputValue, ScriptInput, ScriptPage } from "./api";
import { field } from "./parts";

const COSTS = { capital: 10000, spread: 0.02, slippage: 0.01, commissionPct: 0.05 };
type CostName = keyof typeof COSTS;

export interface RunForm {
  el: HTMLElement;
  /** The values, or null when a field is not valid (the browser shows which). */
  read(): { inputs: Record<string, InputValue>; profile: DataProfile } | null;
}

/** One control per input; `read` gives a value of the type the engine expects. */
function control(
  spec: ScriptInput,
  value: InputValue,
): { el: HTMLElement; read: () => InputValue } {
  const name = `input-${spec.name}`;
  if (spec.choices) {
    const el = h(
      "select",
      { name },
      ...spec.choices.map((c, i) => h("option", { value: i, selected: c === value }, String(c))),
    );
    return { el, read: () => spec.choices![Number(el.value)]! };
  }
  if (typeof spec.default === "boolean") {
    const el = h("input", { name, type: "checkbox", checked: value === true });
    return { el, read: () => el.checked };
  }
  if (typeof spec.default === "number") {
    const step = spec.step ?? (spec.type === "int" ? 1 : "any");
    const el = h("input", { name, type: "number", required: true, value: String(value) });
    // A step counts from `min`, which would refuse a default that is off that grid.
    el.step = spec.type === "int" ? "1" : "any";
    if (spec.step) el.dataset.step = String(step);
    if (spec.min !== undefined) el.min = String(spec.min);
    if (spec.max !== undefined) el.max = String(spec.max);
    return { el, read: () => Number(el.value) };
  }
  const el = h("input", { name, value: String(value) });
  return { el, read: () => el.value };
}

export function runForm(s: ScriptPage, before?: HostedStudy): RunForm {
  const controls = s.inputs
    .filter((i) => i.default !== null)
    .map((i) => ({ name: i.name, spec: i, ...control(i, before?.inputs[i.name] ?? i.default!) }));
  const strategy = s.kind === "strategy";
  const costs = (Object.keys(COSTS) as CostName[]).map((name) => {
    const value = before?.profile[name] ?? COSTS[name];
    const el = h("input", { name, type: "number", min: 0, step: "any", required: true, value });
    return { name, el };
  });
  const form = h(
    "form",
    { class: "library-inputs" },
    controls.length
      ? h(
          "fieldset",
          {},
          h("legend", {}, t("library.inputs")),
          h(
            "div",
            { class: "library-fields" },
            ...controls.map((c) => field(c.spec.type === "pct" ? `${c.name} (%)` : c.name, c.el)),
          ),
        )
      : null,
    strategy
      ? h(
          "fieldset",
          {},
          h("legend", {}, t("library.costs")),
          h(
            "div",
            { class: "library-fields" },
            ...costs.map((c) =>
              field(
                t(c.name === "commissionPct" ? "backtest.commission" : `backtest.${c.name}`),
                c.el,
              ),
            ),
          ),
          h("p", { class: "muted" }, t("library.costs.note")),
        )
      : null,
  );
  form.addEventListener("submit", (e) => e.preventDefault());
  return {
    el: form,
    read() {
      if (!form.reportValidity()) return null;
      const inputs: Record<string, InputValue> = {};
      // Only what differs from the script's own default, so a new version's defaults apply.
      for (const c of controls) {
        const v = c.read();
        if (v !== c.spec.default) inputs[c.name] = v;
      }
      const profile: DataProfile = strategy
        ? { currency: "USD", ...Object.fromEntries(costs.map((c) => [c.name, Number(c.el.value)])) }
        : { costs: "none" };
      return { inputs, profile };
    },
  };
}
