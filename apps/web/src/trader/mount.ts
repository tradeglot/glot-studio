// Trader role wiring: the rail and account chip (S1), then the paper account with the order ticket
// (right column of the Market section) and the positions panel (under the chart), order lines on
// the chart with the market session strip (S4), the signed-out banner (S2), and the command box
// and assistant section (S5, `assistant-wire.ts`), the inbox, bell, price alerts and morning
// report (S6, `inbox-wire.ts`), the Portfolio section and the paper account synced with TradeGlot
// ID (S7, `portfolio-wire.ts`), the Account section with connections, keys, sharing and settings
// (S8, `account-wire.ts`), the Automation section with server-run paper sessions (S10, S11,
// `auto-wire.ts`) with the start card, one switch per bot and A2 proposal cards (S12), and the person's
// own MT5, FxBookCopy and exchange accounts in place of paper (`own-wire.ts`). Kept out of
// `main.ts`, which only calls `mountTrader`.
import { mountAccountStrip } from "../ui/account-strip";
import type { CodeActions } from "../ui/assistant/code-card";
import type { ChartPanel } from "../ui/chart-panel";
import type { CalendarView } from "../ui/market/calendar-view";
import type { Layout } from "../ui/layout";
import { mountSessionStrip } from "../ui/session-strip";
import { mountSignedOut } from "../ui/trader-signed-out";
import { PositionsPanel } from "../ui/positions/positions-panel";
import { Ticket } from "../ui/ticket/ticket";
import { mountTicketSheet, type TicketSheet } from "../ui/ticket/ticket-sheet";
import { mountTraderRail, type RoleSource, type TraderRail } from "../ui/trader-rail";
import { wireAccount } from "./account-wire";
import { wireAssistant } from "./assistant-wire";
import { wireAutomation } from "./auto-wire";
import { wireCalendar } from "./calendar-wire";
import { mountChartLines } from "./chart-lines";
import { draftLines } from "./draft-lines";
import { ownStore, wireOwn, type OwnWiring } from "./own-wire";
import { wireInbox, type InboxWiring } from "./inbox-wire";
import { throttle } from "./paper-math";
import { PaperSession } from "./paper-session";
import { wirePortfolio, type PortfolioWiring } from "./portfolio-wire";

export interface Trader {
  rail: TraderRail;
  session: PaperSession;
  /** The person's own accounts: the one in use, and how to pick one. */
  own: OwnWiring;
  ticket: Ticket;
  /** The ticket as a sheet below 1024 px, opened from the quick bar under the chart. */
  sheet: TicketSheet;
  positions: PositionsPanel;
  inbox: InboxWiring;
  portfolio: PortfolioWiring;
  /** Economic calendar, a tab of the Markets section (`market-wire.ts`). */
  calendar: CalendarView;
  /** The command box's alert action: the price alert form in the Trader role, else `other`. */
  alertAction: (other: () => void) => () => void;
}

/** True when a key press belongs to a field, the code editor, a dialog or a menu. */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      "input, textarea, select, [contenteditable], .monaco-editor, dialog, [role=menu], [role=listbox]",
    ),
  );
}

export function mountTrader(
  layout: Layout,
  roles: RoleSource,
  chart: ChartPanel,
  code: CodeActions,
  bar?: Parameters<typeof wireAssistant>[0]["bar"],
): Trader {
  const rail = mountTraderRail(layout, roles);
  const session = new PaperSession();
  const store = ownStore();
  const strips = mountAccountStrip(layout.roles, session, store);
  layout.roles.append(rail.chip.el);
  // Bars of the ticket's own symbol only: a symbol just picked has none until they arrive.
  const ticket = new Ticket(session, () => chart.liveBars);
  layout.workbench.append(ticket.el);
  const positions = new PositionsPanel(session, (symbol) => {
    const value = session.valueOf(symbol);
    if (value && value !== chart.pick.data) chart.selectData(value);
  });
  layout.chart.append(positions.el);
  const sheet = mountTicketSheet(ticket, layout.workbench, (fn) => session.subscribe(fn));
  layout.chart.append(sheet.bar);
  const inbox = wireInbox({ rail, session, chart, bellHost: layout.roles });
  // Paper orders and the paper draft are drawn only while the paper account is in use.
  const paper = () => store.current === null;
  const extras = [inbox.lines, draftLines(ticket, session, paper)];
  mountChartLines(chart.chart, session, roles, extras, paper);
  const own = wireOwn({ store, rail, session, chart, ticket, positions });
  wireAutomation({ rail, proposals: inbox.proposals, session, own });
  const strip = mountSessionStrip(layout.chart);
  const calendar = wireCalendar(strip.el, roles);
  void mountSignedOut(layout.workbench);
  wireAssistant({ rail, session, ticket, chart, bar, extras: inbox.extras, code });
  const portfolio = wirePortfolio({
    rail,
    session,
    own,
    pick: (symbol) => {
      const value = session.valueOf(symbol);
      rail.show("market");
      if (value && value !== chart.pick.data) chart.selectData(value);
    },
  });

  wireAccount({ rail, session, own });

  const follow = () => session.focus(chart.pick.data);
  const prev = chart.onPick;
  chart.onPick = () => {
    prev();
    follow();
  };
  follow();
  void chart.marketsReady.then(() => {
    session.syncFeeds();
    follow();
  });

  const chip = throttle(() => {
    rail.chip.setEquity(session.account.equity());
    strips.paint();
  }, 250);
  session.subscribe(chip);
  store.subscribe(chip);
  chip();
  void session.loadRules();

  // B and S pick the side anywhere in the Trade section, outside fields.
  document.addEventListener("keydown", (e) => {
    if (roles.role() !== "trader" || rail.current !== "market") return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || typing(e.target)) return;
    if (ticket.dom.form.hidden || !paper()) return;
    const key = e.key.toLowerCase();
    if (key !== "b" && key !== "s") return;
    e.preventDefault();
    ticket.pickSide(key === "b" ? "BUY" : "SELL");
  });
  const alertAction = (other: () => void) => () =>
    roles.role() === "trader" ? inbox.newAlert(chart.pick.data) : other();
  return {
    rail,
    session,
    own,
    ticket,
    sheet,
    positions,
    inbox,
    portfolio,
    calendar,
    alertAction,
  };
}
