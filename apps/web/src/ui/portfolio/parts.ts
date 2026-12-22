// Small builders shared by the Portfolio views: a card with a head, a number tile, a table
// context over the paper session, and the direction of a number for blue up / orange down.
import { t, type MessageKey } from "../../i18n";
import type { PaperSession } from "../../trader/paper-session";
import { h } from "../dom";
import type { TableContext } from "../positions/tables";
import { toast } from "../toast";
import { editLevel } from "../positions/edit-cell";

export const dirOf = (x: number | null) => (x === null || x === 0 ? "flat" : x > 0 ? "up" : "down");

export interface Card {
  el: HTMLElement;
  head: HTMLElement;
  body: HTMLElement;
}

/** A titled card; `extra` goes at the right of the head. */
export function card(cls: string, title: string, ...extra: (Node | null)[]): Card {
  const id = `pf-${cls}-title`;
  const head = h(
    "div",
    { class: "pf-card-head" },
    h("h3", { class: "pf-card-title", id }, title),
    ...extra.filter((x): x is Node => x !== null),
  );
  const body = h("div", { class: "pf-card-body" });
  const el = h("section", { class: `pf-card ${cls}`, "aria-labelledby": id }, head, body);
  return { el, head, body };
}

export interface Tile {
  el: HTMLElement;
  set(value: string, note: string, dir?: string): void;
}

export function tile(key: string, label: MessageKey): Tile {
  const value = h("div", { class: "pf-tile-value" });
  const note = h("div", { class: "pf-tile-note muted" });
  const el = h(
    "div",
    { class: "pf-tile", "data-tile": key },
    h("div", { class: "pf-tile-label" }, t(label)),
    value,
    note,
  );
  return {
    el,
    set(v, n, dir = "flat") {
      value.textContent = v;
      value.dataset.dir = dir;
      note.textContent = n;
    },
  };
}

/** Percent with a sign and two decimals: +0.12%, −3.10%. */
export function signedPct(x: number, decimals = 2): string {
  const body = Math.abs(x).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return (x < 0 ? "\u2212" : x > 0 ? "+" : "") + body + "%";
}

/**
 * Table actions over the paper account. `editing` tells the view a cell is a field (no redraw
 * until it is done); `redraw` draws again afterwards.
 */
export function tableContext(
  session: PaperSession,
  pick: (symbol: string) => void,
  editing: (on: boolean) => void,
  redraw: () => void,
): TableContext {
  const account = session.account;
  return {
    scale: (s) => session.scale(s),
    quote: (s) => account.quote(s),
    close: (id) => {
      const r = account.close(id);
      if (!r.ok) toast(t(`trader.positions.closeError.${r.error ?? "notOpen"}`), "problem");
    },
    cancel: (id) => void account.cancel(id),
    edit: (id, field, cell) => {
      const on = editLevel(session, id, field, cell, () => {
        editing(false);
        redraw();
      });
      editing(on);
    },
    pick,
  };
}
