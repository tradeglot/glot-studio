// What a row of the person's own account offers. MT5 demo: close all or half, change the levels, cancel or
// change a waiting order, each sent once by its own press. MT5 real: the same, as gold links to the page
// where that one action is signed. Other venues give no such path here, so their rows have no actions.
import { getLang, t, type MessageKey } from "../../i18n";
import type { ActiveAccount } from "../../trader/active-account";
import { levelOf } from "../../trader/mt5-login";
import {
  signMt5Url,
  type OwnAction,
  type OwnOrder,
  type OwnPosition,
} from "../../trader/own-accounts";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { toast } from "../toast";
import type { RowActions } from "./parts";

export interface OwnActions {
  position: RowActions<OwnPosition>;
  order: RowActions<OwnOrder>;
}

const half = (lots: string | null) => Math.floor(Number(lots ?? 0) * 50 + 1e-9) / 100;

/** Asks for new levels in a small dialog; `onSave` gets what was typed, already checked. */
function askLevels(
  title: string,
  row: { stop: string | null; target: string | null; price?: string },
  onSave: (v: { stop: string | null; target: string | null; price?: string }) => void,
): void {
  const field = (name: string, label: MessageKey, value: string) => {
    const el = h("input", {
      class: "ac-input",
      name,
      value,
      inputmode: "decimal",
      autocomplete: "off",
    });
    return { el, box: h("label", { class: "ac-field" }, t(label), el) };
  };
  const price =
    row.price === undefined ? null : field("own-new-price", "trader.ticket.price", row.price);
  const stop = field("own-new-stop", "acct.mt5login.stop", row.stop ?? "");
  const target = field("own-new-target", "acct.mt5login.target", row.target ?? "");
  const bad = h("p", { class: "ac-refuse", role: "alert", hidden: true });
  const form = h(
    "form",
    {},
    h("h2", { id: "own-levels-title" }, title),
    price?.box,
    stop.box,
    target.box,
    bad,
    h(
      "div",
      { class: "dialog-actions" },
      h(
        "button",
        { type: "button", class: "btn", onclick: () => dialog.close() },
        t("acct.mt5login.cancel"),
      ),
      h("button", { type: "submit", class: "btn btn-primary" }, t("acct.mt5login.save")),
    ),
  );
  const dialog = h(
    "dialog",
    { class: "dialog own-levels", "aria-labelledby": "own-levels-title" },
    form,
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const s = levelOf(stop.el.value);
    const g = levelOf(target.el.value);
    const p = price ? levelOf(price.el.value) : undefined;
    if (s === undefined || g === undefined || (price && !p)) {
      bad.textContent = t("acct.mt5login.err.bad_request");
      bad.hidden = false;
      return;
    }
    dialog.close();
    onSave({ stop: s, target: g, ...(p ? { price: p } : {}) });
  });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  stop.el.focus();
}

export function ownActions(store: ActiveAccount, origin: () => string): OwnActions {
  const a = store.current;
  if (!a?.trades || a.venue !== "mt5") return { position: null, order: null };
  const real = a.money === "real";

  /** Sends on a demo account; on a real one opens the signing page. */
  const run = async (action: OwnAction, body: Record<string, string | null>) => {
    if (real) {
      window.open(signMt5Url(origin(), a.id, action, body, getLang()), "_blank", "noopener");
      return;
    }
    const r = await store.send(action, body);
    if (r) toast(t(r.text, { code: r.code ?? "" }), r.done ? undefined : "problem");
  };
  const press = (key: MessageKey, act: string, label: string, fn: () => void, off = false) =>
    h(
      "button",
      {
        type: "button",
        class: `btn btn-ghost row-action${real ? " ac-real-go" : ""}`,
        "data-act": act,
        "aria-label": label,
        title: label,
        disabled: off,
        onclick: fn,
      },
      t(key),
    );
  /** Closing or cancelling on a demo account needs a hold; a real one is signed on its own page. */
  const end = (key: MessageKey, act: string, label: string, fn: () => void) => {
    if (real) return press(key, act, label, fn);
    const b = new HoldButton({ label: t(key), className: "own-row-hold", onFire: fn });
    b.button.dataset.act = act;
    b.button.setAttribute("aria-label", `${label}. ${t("own.holdHint")}`);
    return b.el;
  };
  return {
    position: (p) => {
      const part = half(p.lots);
      const name = `${p.symbol} ${p.id}`;
      return [
        press("acct.mt5login.levels", "levels", t("acct.mt5login.levelsFor", { name }), () =>
          askLevels(
            t("acct.mt5login.levelsTitle", { name }),
            { stop: p.stop, target: p.target },
            (v) => void run("levels", { ticket: p.id, stop: v.stop, target: v.target }),
          ),
        ),
        press(
          "trader.positions.half",
          "half",
          t("trader.positions.halfOne", { symbol: p.symbol }),
          () => void run("close", { ticket: p.id, lots: part.toFixed(2) }),
          part < 0.01,
        ),
        end(
          "trader.positions.close",
          "close",
          t("trader.positions.closeOne", { symbol: p.symbol }),
          () => void run("close", { ticket: p.id }),
        ),
      ];
    },
    order: (o) => {
      const name = `${o.symbol} ${o.id}`;
      return [
        press("acct.mt5login.levels", "change", t("own.changeOrder", { name }), () =>
          askLevels(
            t("own.changeOrder", { name }),
            o,
            (v) =>
              void run("change", {
                ticket: o.id,
                price: v.price ?? o.price,
                stop: v.stop,
                target: v.target,
              }),
          ),
        ),
        end(
          "trader.positions.cancel",
          "cancel",
          t("trader.positions.cancelOne", { symbol: o.symbol }),
          () => void run("cancel", { ticket: o.id }),
        ),
      ];
    },
  };
}
