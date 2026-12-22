// Sign A3 limits: a modal with
// the plain terms (account, decider, symbols, risk per order, daily loss, pause at drawdown, max
// open, ends), the teal Paper badge, the "no level can withdraw" box, an explicit risk checkbox and
// "Sign with passkey". Only the person opens it, from the Automation section (the session form or
// the signed limits card); voice and the assistant cannot. Signed out it asks to sign in; without a
// passkey it says so and points to TradeGlot ID. Paper only: nothing here places an order.
import { addPasskey } from "../../account/passkey";
import { t } from "../../i18n";
import {
  DURATIONS,
  MAX_DAYS,
  deciderName,
  endsAtFor,
  signRefusal,
  termsProblem,
  type Terms,
} from "../../trader/mandates";
import { signMandate, type SignContext } from "../../trader/mandate-sign";
import { h } from "../dom";
import { toast } from "../toast";
import { dateOf, paperBadge, pct } from "./parts";

export interface MandateDialogOpts {
  terms: Terms;
  ctx: SignContext;
  /** After a mandate is stored (ID's `{ mandate }` answer). */
  onSigned: (body: Record<string, unknown>) => void;
  now?: () => number;
}

function row(label: string, value: string | HTMLElement, key: string): HTMLElement {
  return h(
    "div",
    { class: "mandate-row", "data-term": key },
    h("dt", {}, label),
    h("dd", { class: "num" }, value),
  );
}

const leq = (s: string) => `\u2264 ${s}`;

export function openMandateDialog(o: MandateDialogOpts): HTMLDialogElement {
  const now = o.now ?? Date.now;
  const ctx = { ...o.ctx };
  const name = deciderName(o.terms.decider);
  const days = h(
    "select",
    { class: "alerts-input mandate-days", id: "mandate-days", "aria-label": t("mandate.days") },
    ...DURATIONS.map((d) =>
      h("option", { value: String(d), selected: d === MAX_DAYS }, t("mandate.daysN", { n: d })),
    ),
  );
  const ends = h("span", { class: "mandate-ends" });
  const terms = (): Terms => ({ ...o.terms, endsAt: endsAtFor(now(), Number(days.value)) });
  const agree = h("input", { type: "checkbox", id: "mandate-agree", class: "mandate-agree" });
  const problem = h("p", { class: "alerts-problem mandate-problem", role: "alert" });
  const gate = h("div", { class: "mandate-gate" });
  const sign = h(
    "button",
    { type: "button", class: "btn btn-primary mandate-sign" },
    t("mandate.sign"),
  );
  const cancel = h(
    "button",
    { type: "button", class: "btn btn-ghost mandate-cancel" },
    t("mandate.cancel"),
  );
  let busy = false;

  const noPasskey = (): HTMLElement => {
    const box = h(
      "div",
      { class: "mandate-nokey", "data-state": "no-passkey" },
      h("p", {}, t(ctx.supported ? "mandate.noPasskey" : "mandate.unsupported")),
    );
    if (ctx.idOrigin)
      box.append(
        h(
          "a",
          { href: ctx.idOrigin, target: "_blank", rel: "noopener", class: "mandate-id-link" },
          t("mandate.openId"),
        ),
      );
    if (ctx.supported) {
      const add = h("button", { type: "button", class: "btn btn-small" }, t("mandate.addHere"));
      add.addEventListener("click", () => {
        add.disabled = true;
        void addPasskey(t("mandate.passkeyName"))
          .then(() => {
            ctx.passkeys = 1;
            paint();
          })
          .catch(() => {
            add.disabled = false;
            problem.textContent = t("mandate.addFailed");
          });
      });
      box.append(" ", add);
    }
    return box;
  };

  const paint = () => {
    ends.textContent = dateOf(terms().endsAt);
    const why = termsProblem(terms(), ctx.caps, now());
    if (ctx.signedIn !== true) {
      gate.replaceChildren(
        h(
          "div",
          { class: "mandate-nokey", "data-state": "signed-out" },
          h("p", {}, t(ctx.signedIn === "off" ? "mandate.off" : "mandate.signedOut")),
        ),
      );
    } else if (ctx.passkeys === 0 || !ctx.supported) gate.replaceChildren(noPasskey());
    else gate.replaceChildren();
    if (why && !busy) problem.textContent = t(`mandate.problem.${why}`);
    const ready = ctx.signedIn === true && ctx.supported && ctx.passkeys !== 0 && !why;
    sign.disabled = busy || !ready || !agree.checked;
  };

  const doSign = async () => {
    busy = true;
    problem.textContent = "";
    sign.textContent = t("mandate.signing");
    paint();
    try {
      const body = await signMandate(terms());
      toast(t("mandate.done", { date: dateOf(terms().endsAt) }));
      dialog.close();
      o.onSigned(body);
    } catch (e) {
      const r = signRefusal(e);
      if (r.key === "mandate.err.noPasskey") ctx.passkeys = 0;
      problem.textContent = r.detail ? `${t(r.key)} ${r.detail}` : t(r.key);
    } finally {
      busy = false;
      sign.textContent = t("mandate.sign");
      if (dialog.open) paint();
    }
  };

  const tm = o.terms;
  const dialog = h(
    "dialog",
    { class: "dialog mandate-dialog", "aria-labelledby": "mandate-title" },
    h(
      "div",
      { class: "mandate-head" },
      h("h2", { id: "mandate-title" }, t("mandate.title", { name })),
      paperBadge(),
    ),
    h("p", { class: "muted mandate-intro" }, t("mandate.intro", { name })),
    h(
      "dl",
      { class: "mandate-terms" },
      row(t("mandate.account"), t("mandate.paper"), "account"),
      row(t("mandate.decider"), name, "decider"),
      row(t("mandate.symbols"), tm.symbols.join(", "), "symbols"),
      row(t("mandate.risk"), leq(pct(tm.maxRiskPct)), "maxRiskPct"),
      row(t("mandate.daily"), leq(pct(tm.dailyLossPct)), "dailyLossPct"),
      row(t("mandate.drawdown"), pct(tm.pauseDrawdownPct), "pauseDrawdownPct"),
      row(t("mandate.maxOpen"), leq(String(tm.maxOpen)), "maxOpen"),
      row(t("mandate.ends"), h("span", { class: "mandate-ends-cell" }, days, ends), "endsAt"),
    ),
    h("p", { class: "mandate-box" }, t("mandate.box")),
    h(
      "label",
      { class: "mandate-check", for: "mandate-agree" },
      agree,
      h("span", {}, t("mandate.agree")),
    ),
    gate,
    problem,
    h("div", { class: "dialog-actions mandate-actions" }, cancel, sign),
    h("p", { class: "muted mandate-foot" }, t("mandate.foot")),
  );
  days.addEventListener("change", paint);
  agree.addEventListener("change", paint);
  cancel.addEventListener("click", () => dialog.close());
  sign.addEventListener("click", () => void doSign());
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  paint();
  dialog.showModal();
  return dialog;
}
