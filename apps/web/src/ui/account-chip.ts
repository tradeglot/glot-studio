// Account chip and menu: a teal pill
// with the paper equity in the Trader top bar (live once `trader/mount.ts` wires the account), in place of the PAPER label. The menu lists the
// paper account (the only one orders can use), the person's venue connections as read only, and a
// real-money row that is always disabled here (real money is per country and this
// Studio has no real-money path). Nothing in this menu can place an order.
import { START_BALANCE } from "@glot-studio/paper";
import { loadAccount, type AccountState } from "../account/account";
import { accountApi } from "../account/api";
import { formatDecimal } from "../backtest/format";
import { t } from "../i18n";
import { h } from "./dom";

/** Default origin of TradeGlot ID when `/api/me` does not name one. */
const ID_ORIGIN = "https://id.tradeglot.com";

interface Venue {
  venue: string;
  name: string;
  connected: boolean;
}

interface MenuData {
  account: AccountState;
  venues: Venue[];
  /** True when the person's country has a real-money level switched on at TradeGlot ID. */
  realOn: boolean;
}

async function connectedVenues(): Promise<Venue[]> {
  try {
    const r = await accountApi<{ venues?: Venue[] }>("account/connections");
    return (r.venues ?? []).filter((v) => v.connected && typeof v.name === "string");
  } catch {
    return []; // failures stay hidden: the menu then shows paper only
  }
}

/** Whether any real-money level is on in the person's country; false when unknown. */
async function realSwitchedOn(account: AccountState, fetcher = fetch): Promise<boolean> {
  try {
    const { country } = await accountApi<{ country?: string | null }>("account/profile");
    if (!country || !/^[A-Za-z]{2}$/.test(country)) return false;
    const origin = account.signInOrigin ?? ID_ORIGIN;
    const r = await fetcher(new URL(`/countries/${country.toUpperCase()}`, origin));
    if (!r.ok) return false;
    const body = (await r.json()) as Record<string, unknown>;
    return body.realA01 === true || body.realA2 === true || body.realA3 === true;
  } catch {
    return false;
  }
}

async function loadMenu(): Promise<MenuData> {
  const account = await loadAccount();
  if (!account.user) return { account, venues: [], realOn: false };
  const [venues, realOn] = await Promise.all([connectedVenues(), realSwitchedOn(account)]);
  return { account, venues, realOn };
}

function row(
  cls: string,
  main: string,
  note: string,
  attrs: Record<string, string | boolean | EventListener> = {},
): HTMLElement {
  return h(
    "button",
    { type: "button", class: `chip-row ${cls}`, role: "menuitem", tabindex: -1, ...attrs },
    h("span", { class: "chip-row-main" }, main),
    h("span", { class: "chip-row-note" }, note),
  );
}

export interface AccountChip {
  readonly el: HTMLElement;
  /** Shows the paper equity (the caller throttles; see `trader/mount.ts`). */
  setEquity(equity: number): void;
}

export function mountAccountChip(host: HTMLElement): AccountChip {
  const balance = formatDecimal(START_BALANCE, 2);
  const text = h("span", { class: "account-chip-text" }, t("trader.chip.paper", { balance }));
  const chip = h(
    "button",
    {
      type: "button",
      class: "account-chip",
      "data-mode": "paper",
      "aria-haspopup": "menu",
      "aria-expanded": "false",
      "aria-label": t("trader.chip.label", { balance }),
      onclick: () => (menu.hidden ? open() : close()),
    },
    h("span", { class: "account-chip-dot", "aria-hidden": "true" }),
    text,
  );
  const menu = h("div", {
    class: "account-menu-pop",
    role: "menu",
    "aria-label": t("trader.chip.menu"),
    hidden: true,
  });
  const wrap = h("div", { class: "account-chip-wrap" }, chip, menu);
  host.append(wrap);
  let data: MenuData | null = null;
  let loading: Promise<void> | null = null;

  function render(): void {
    const focused = items().indexOf(document.activeElement as HTMLElement);
    const rows: HTMLElement[] = [
      row("chip-paper", t("trader.chip.paperRow"), t("trader.chip.paperNote"), {
        role: "menuitemradio",
        "aria-checked": "true",
        onclick: () => close(),
      }),
    ];
    for (const v of data?.venues ?? []) {
      rows.push(
        row("chip-venue", v.name, t("trader.chip.readOnly"), {
          "aria-disabled": "true",
          "data-venue": v.venue,
        }),
      );
    }
    if (data?.account.user)
      rows.push(
        row("chip-pass", t("acct.pass.addShort"), t("acct.pass.chipNote"), {
          onclick: () => {
            close();
            location.hash = "#trade/account/pass";
          },
        }),
      );
    const reason = data?.realOn ? t("trader.chip.realLater") : t("trader.chip.realOff");
    rows.push(row("chip-real", t("trader.chip.real"), reason, { "aria-disabled": "true" }));
    const account = data?.account;
    if (account && !account.user && account.providers.length) {
      rows.push(
        row("chip-signin", t("trader.chip.signIn"), t("trader.chip.signInNote"), {
          onclick: () => {
            close();
            document.querySelector<HTMLElement>('[data-action="sign-in"]')?.click();
          },
        }),
      );
    }
    menu.replaceChildren(...rows);
    if (focused >= 0) rows[Math.min(focused, rows.length - 1)]?.focus();
  }

  const items = () => [...menu.querySelectorAll<HTMLElement>(".chip-row")];

  function open(): void {
    render();
    menu.hidden = false;
    chip.setAttribute("aria-expanded", "true");
    items()[0]?.focus();
    loading ??= loadMenu().then((d) => {
      data = d;
      if (!menu.hidden) render();
    });
  }

  function close(focusChip = true): void {
    if (menu.hidden) return;
    menu.hidden = true;
    chip.setAttribute("aria-expanded", "false");
    if (focusChip) chip.focus();
  }

  wrap.addEventListener("keydown", (e) => {
    if (menu.hidden) return;
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") close();
    else if (e.key === "ArrowDown") list[(i + 1) % list.length]?.focus();
    else if (e.key === "ArrowUp") list[(i - 1 + list.length) % list.length]?.focus();
    else {
      if (e.key === "Tab") close(false);
      return;
    }
    e.preventDefault();
  });
  document.addEventListener("pointerdown", (e) => {
    if (!wrap.contains(e.target as Node)) close(false);
  });
  return {
    el: wrap,
    setEquity(equity) {
      const value = formatDecimal(equity.toFixed(2), 2);
      const next = t("trader.chip.paper", { balance: value });
      if (text.textContent === next) return;
      text.textContent = next;
      chip.setAttribute("aria-label", t("trader.chip.label", { balance: value }));
    },
  };
}
