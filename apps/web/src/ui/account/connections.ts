// Connections list (C22, DT05) and the sharing switches with the partner. Venues are read only
// (A0) and there is no order button here; an account opened with a trade pass (`pass-row.ts`) links to
// the page where each real order is signed. Removing a venue and resetting paper need a 1 s
// hold. Sharing switches are all off until the person turns one on (TradeGlot ID, K8).
import { accountApi } from "../../account/api";
import { t, type MessageKey } from "../../i18n";
import type { AccountData } from "../../trader/account-data";
import type { PaperSession } from "../../trader/paper-session";
import { CATALOG, SHARE_NAMES, howKey, type IdVenue, type ShareName } from "../../trader/venues";
import { h } from "../dom";
import { HoldButton } from "../hold-button";
import { card } from "../portfolio/parts";
import type { Terminal } from "../../trader/terminals";
import { mt5LoginRow } from "./mt5-login";
import { passRow } from "./pass-row";
import { openTerminal, terminalNote } from "./terminal";
import { openVenuePnl } from "./venue-pnl";
import { toast } from "../toast";
import { getPartner, partnerId, partnerName } from "../../partner";

export interface ConnectionsDeps {
  session: PaperSession;
  data: AccountData | null;
  /** Opens Add connection, optionally with one entry picked. */
  add: (id?: string) => void;
  reload: () => void;
  /** Uses this account (`own-accounts.ts` key) on the trading desk. */
  use: (key: string) => void;
}

/** "Use": this account for the ticket, the orders and the portfolio. */
export const useButton = (key: string, name: string, use: ConnectionsDeps["use"]): HTMLElement =>
  h(
    "button",
    {
      type: "button",
      class: "btn btn-primary ac-use",
      "aria-label": t("own.useFor", { name }),
      onclick: () => use(key),
    },
    t("own.useIt"),
  );

export type State = "paper" | "real" | "linked" | "muted" | "coming" | "external";

export function badge(state: State, key: MessageKey): HTMLElement {
  return h("span", { class: "ac-badge", "data-state": state }, t(key));
}

export function row(
  id: string,
  name: string,
  what: string,
  state: HTMLElement,
  level: string,
  note: string,
  action: Node | null,
): HTMLElement {
  return h(
    "tr",
    { "data-conn": id },
    h("th", { scope: "row" }, name),
    h("td", {}, what),
    h("td", {}, state),
    h("td", { class: "num" }, level),
    h("td", { class: "muted" }, note),
    h("td", { class: "ac-action-cell" }, action),
  );
}

const shareList = (d: AccountData) => {
  const on = SHARE_NAMES.filter((n) => d.shares[n]);
  if (!on.length) return t("acct.conn.shareNone");
  const key = (n: ShareName) => `acct.share.list${n[0]!.toUpperCase()}${n.slice(1)}` as MessageKey;
  return t("acct.conn.shareNote", { list: on.map((n) => t(key(n))).join(", ") });
};

function venueRow(v: IdVenue, deps: ConnectionsDeps): HTMLElement {
  const known = CATALOG.find((e) => e.id === v.id);
  const remove = new HoldButton({
    label: t("acct.conn.remove"),
    ms: 1000,
    className: "btn ac-remove",
    onFire: () => {
      const path = v.kind === "key" ? `account/venue-keys/${v.id}` : `account/connections/${v.id}`;
      accountApi(path, { method: "DELETE" }).then(
        () => {
          toast(t("acct.conn.removed", { name: v.name }));
          deps.reload();
        },
        () => toast(t("acct.conn.removeFailed", { name: v.name }), "problem"),
      );
    },
  });
  return row(
    v.id,
    v.name,
    `${t(`acct.kind.${known?.kind ?? "crypto"}` as MessageKey)} · ${t(howKey(known ?? { how: v.kind }))}`,
    badge("muted", "acct.state.readOnly"),
    v.level,
    t("acct.conn.venueNote"),
    h(
      "span",
      { class: "ac-actions" },
      h(
        "button",
        {
          type: "button",
          class: "btn ac-pnl-open",
          "aria-label": t("acct.conn.pnlFor", { name: v.name }),
          onclick: () => openVenuePnl(v.id, v.name),
        },
        t("acct.conn.pnl"),
      ),
      remove.el,
    ),
  );
}

/** The MT5 row before any terminal is linked. */
const mt5Row = (deps: ConnectionsDeps) =>
  row(
    "mt5",
    "MT5 · GlotLink",
    t("acct.kind.mt5"),
    badge("muted", "acct.state.notLinked"),
    "–",
    t("acct.conn.mt5Note"),
    h(
      "button",
      { type: "button", class: "btn", onclick: () => deps.add("mt5") },
      t("acct.conn.link"),
    ),
  );

function terminalRow(x: Terminal, deps: ConnectionsDeps): HTMLElement {
  const name = `MT5 · ${x.name}`;
  const remove = new HoldButton({
    label: t("acct.conn.remove"),
    ms: 1000,
    className: "btn ac-remove",
    onFire: () => {
      accountApi(`account/terminals/${x.id}`, { method: "DELETE" }).then(
        () => {
          toast(t("acct.mt5.removed", { name }));
          deps.reload();
        },
        () => toast(t("acct.conn.removeFailed", { name }), "problem"),
      );
    },
  });
  const view = h(
    "button",
    {
      type: "button",
      class: "btn ac-mt5-view",
      "aria-label": t("acct.mt5.viewFor", { name }),
      onclick: () => openTerminal(x),
    },
    t("acct.mt5.view"),
  );
  return row(
    `mt5-${x.id}`,
    name,
    t("acct.kind.mt5"),
    badge(x.status === "online" ? "linked" : "muted", `acct.mt5.state.${x.status}`),
    "A0",
    terminalNote(x),
    h("span", { class: "ac-actions" }, x.account ? view : null, remove.el),
  );
}

function paperRow(deps: ConnectionsDeps): HTMLElement {
  const reset = new HoldButton({
    label: t("acct.conn.reset"),
    ms: 1000,
    className: "btn ac-reset",
    onFire: () => {
      deps.session.account.reset();
      toast(t("acct.conn.resetDone"));
    },
  });
  return row(
    "paper",
    t("acct.conn.paper"),
    t("acct.conn.paperWhat"),
    badge("paper", "acct.state.running"),
    deps.data?.mandate ? "A3" : "A1",
    t("acct.conn.paperNote"),
    reset.el,
  );
}

function partnerRow(d: AccountData, deps: ConnectionsDeps): HTMLElement {
  const linked = d.partners.includes(partnerId());
  const action = linked
    ? h(
        "button",
        { type: "button", class: "btn ac-share-open", onclick: focusSharing },
        t("acct.conn.share"),
      )
    : h(
        "button",
        { type: "button", class: "btn", onclick: () => deps.add(partnerId()) },
        t("acct.conn.link"),
      );
  return row(
    partnerId(),
    partnerName(),
    t("acct.kind.partner"),
    linked ? badge("linked", "acct.state.linked") : badge("muted", "acct.state.notLinked"),
    "–",
    linked ? shareList(d) : "",
    action,
  );
}

function alertsRow(deps: ConnectionsDeps): HTMLElement {
  return row(
    "tradingview",
    "TradingView alerts",
    t("acct.kind.alerts"),
    badge("linked", "acct.state.linked"),
    "A1",
    t("acct.conn.alertsNote"),
    h(
      "button",
      { type: "button", class: "btn", onclick: () => deps.add("tradingview") },
      t("acct.conn.manage"),
    ),
  );
}

function rows(deps: ConnectionsDeps): HTMLElement[] {
  const d = deps.data;
  const out = [paperRow(deps)];
  if (d?.signedIn) {
    out.push(
      ...(getPartner() ? [partnerRow(d, deps)] : []),
      ...d.venues.filter((v) => v.connected).map((v) => venueRow(v, deps)),
      ...(d.alerts ? [alertsRow(deps)] : []),
      ...d.passAccounts.map((a) => passRow(a, d, deps)),
      ...d.mt5.accounts.map((a) => mt5LoginRow(a, d.mt5.on, deps)),
      ...(d.terminals.length ? d.terminals.map((x) => terminalRow(x, deps)) : [mt5Row(deps)]),
    );
  }
  const fx = CATALOG.find((c) => c.id === "fxbookcopy")!;
  out.push(
    row(
      "fxbookcopy",
      fx.name,
      t("acct.kind.copy"),
      badge("external", "acct.state.external"),
      "–",
      t("acct.conn.copyNote"),
      h(
        "span",
        { class: "ac-actions" },
        d?.signedIn
          ? h(
              "button",
              { type: "button", class: "btn ac-pass-add", onclick: () => deps.add(fx.id) },
              t("acct.pass.addShort"),
            )
          : null,
        h(
          "a",
          { class: "btn", href: fx.url!, target: "_blank", rel: "noopener noreferrer" },
          t("acct.conn.open"),
        ),
      ),
    ),
  );
  return out;
}

function focusSharing(): void {
  const first = document.querySelector<HTMLElement>(".ac-share .ac-switch");
  first?.scrollIntoView({ block: "center" });
  first?.focus();
}

export function connectionsCard(deps: ConnectionsDeps): HTMLElement {
  const signedIn = deps.data?.signedIn === true;
  const add = signedIn
    ? h(
        "button",
        { type: "button", class: "btn btn-primary ac-add", onclick: () => deps.add() },
        t("acct.conn.add"),
      )
    : null;
  const c = card("ac-conn", t("acct.conn.title"), add);
  const cols: MessageKey[] = ["name", "what", "state", "level", "note", "action"].map(
    (k) => `acct.conn.col.${k}` as MessageKey,
  );
  c.body.append(
    h(
      "table",
      { class: "ac-table" },
      h("thead", {}, h("tr", {}, ...cols.map((k) => h("th", { scope: "col" }, t(k))))),
      h("tbody", {}, ...rows(deps)),
    ),
  );
  if (deps.data && !signedIn)
    c.body.append(h("p", { class: "pf-note muted" }, t("acct.conn.signedOutNote")));
  return c.el;
}

/** The four switches; disabled until the partner is linked. */
export function sharingCard(data: AccountData): HTMLElement {
  const c = card("ac-share", t("acct.share.title"));
  const linked = data.partners.includes(partnerId());
  const status = h("p", { class: "ac-share-status", role: "status" });
  const items = SHARE_NAMES.map((name) => {
    const id = `ac-share-${name}`;
    const input = h("input", {
      type: "checkbox",
      role: "switch",
      class: "ac-switch",
      id,
      "data-share": name,
      "aria-describedby": `${id}-note`,
      disabled: !linked,
    });
    input.checked = data.shares[name];
    input.addEventListener("change", () => {
      const want = input.checked;
      input.disabled = true;
      status.textContent = "";
      accountApi<{ shares?: unknown }>(`account/partners/${partnerId()}/shares`, {
        method: "PUT",
        body: { [name]: want },
      })
        .then(
          (r) => {
            const s = (r.shares ?? {}) as Record<string, unknown>;
            data.shares[name] = s[name] === true;
          },
          () => {
            status.textContent = t("acct.share.failed");
          },
        )
        .finally(() => {
          input.checked = data.shares[name];
          input.disabled = false;
        });
    });
    const label = `acct.share.${name}` as MessageKey;
    return h(
      "div",
      { class: "ac-share-row" },
      input,
      h(
        "div",
        {},
        h("label", { for: id, class: "ac-share-name" }, t(label)),
        h(
          "div",
          { id: `${id}-note`, class: "ac-share-note muted" },
          t(`${label}Note` as MessageKey),
        ),
      ),
    );
  });
  c.body.append(
    ...(linked ? [] : [h("p", { class: "pf-note" }, t("acct.share.needsLink"))]),
    ...items,
    status,
    h("p", { class: "pf-note muted" }, t("acct.share.foot")),
  );
  return c.el;
}
