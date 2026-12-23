// Economic calendar wiring: the opener in the strip under the chart (the view is placed in the
// Markets section by `market-wire.ts`), and one read when the Trader role is first shown, then every 30 minutes while it is
// (every two while the figures of a fresh release are missing).
import { CalendarView } from "../ui/market/calendar-view";
import type { RoleSource } from "../ui/trader-rail";
import { CalendarFeed } from "./calendar";

export function wireCalendar(strip: HTMLElement, roles: RoleSource): CalendarView {
  const feed = new CalendarFeed();
  const view = new CalendarView(feed);
  strip.firstElementChild?.after(view.opener);
  const tick = () => {
    if (roles.role() !== "trader") return view.close();
    void feed.refresh();
    view.render();
  };
  roles.onChange(tick);
  tick();
  // The countdown changes every minute; the feed reads again only when it is due. A focused row is
  // left alone.
  setInterval(() => {
    if (!view.el.contains(document.activeElement)) tick();
  }, 60_000);
  return view;
}
