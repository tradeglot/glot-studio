// Economic calendar of the Market section: a button in the strip under the chart that names the
// next high-impact release, and the view it opens over the chart (days, filters, sources). Times
// are the browser's. Dates only, no forecasts or results; nothing here trades.
import { getLang, t, type MessageKey } from "../../i18n";
import { enCalendar } from "../../i18n/en-calendar";
import {
  CURRENCIES,
  eventDay,
  isPast,
  localDay,
  nextEvent,
  pickEvents,
  timeLeft,
  type CalendarEvent,
  type CalendarFeed,
  type CalendarFilter,
} from "../../trader/calendar";
import { clear, h } from "../dom";

const KEY = "glot.calendar.filter";
const DAY = 86_400_000;

function savedFilter(): CalendarFilter {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<CalendarFilter> | null;
    return { all: v?.all === true, off: Array.isArray(v?.off) ? v.off.map(String) : [] };
  } catch {
    return { all: false, off: [] };
  }
}

/** Release name in the Studio's language; an unknown kind keeps the server's English title. */
export function eventName(e: CalendarEvent): string {
  const key = `calendar.kind.${e.kind}`;
  return key in enCalendar ? t(key as MessageKey) : e.title;
}

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

function left(e: CalendarEvent, now: number): string {
  const { d, h: hours, m } = timeLeft(Date.parse(e.time!) - now);
  if (d) return t("calendar.in.days", { d, h: hours });
  return hours ? t("calendar.in.hours", { h: hours, m }) : t("calendar.in.minutes", { m });
}

function dayName(day: string, now: number): string {
  if (day === localDay(now)) return t("calendar.today");
  if (day === localDay(now + DAY)) return t("calendar.tomorrow");
  return new Date(`${day}T12:00:00`).toLocaleDateString(getLang() === "vi" ? "vi-VN" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export class CalendarView {
  readonly el: HTMLElement;
  /** Opens the view; sits in the session strip. */
  readonly opener = h("button", {
    type: "button",
    class: "cal-open",
    onclick: () => this.open(),
  });
  private filter = savedFilter();
  private readonly filters = h("div", {
    class: "cal-filters",
    role: "group",
    "aria-label": t("calendar.filters"),
  });
  private readonly note = h("p", { class: "mk-note muted", role: "status" });
  private readonly list = h("div", { class: "cal-list", tabindex: "0" });

  constructor(
    private readonly feed: CalendarFeed,
    private readonly now: () => number = Date.now,
  ) {
    this.el = h(
      "section",
      { class: "calendar-view", hidden: true, "aria-labelledby": "cal-title" },
      h(
        "div",
        { class: "mk-head" },
        h("h2", { class: "mk-title", id: "cal-title" }, t("calendar.title")),
        this.filters,
        h(
          "button",
          { type: "button", class: "btn btn-ghost mk-close", onclick: () => this.close(true) },
          t("market.close"),
        ),
      ),
      this.note,
      this.list,
    );
    this.el.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !e.defaultPrevented) this.close(true);
    });
    feed.subscribe(() => this.render());
    this.render();
  }

  open(): void {
    this.el.hidden = false;
    void this.feed.refresh();
    this.render();
    this.filters.querySelector("button")?.focus();
  }

  close(focus = false): void {
    this.el.hidden = true;
    if (focus) this.opener.focus();
  }

  render(): void {
    this.renderOpener();
    if (this.el.hidden) return;
    const now = this.now();
    this.renderFilters();
    const events = pickEvents(this.feed.events, this.filter, now);
    const failed = this.feed.status === "error";
    this.note.textContent = failed
      ? t(this.feed.events.length ? "calendar.stale" : "calendar.error")
      : t("calendar.note");
    clear(this.list);
    if (failed)
      this.list.append(
        h(
          "button",
          { type: "button", class: "btn cal-retry", onclick: () => void this.feed.refresh(true) },
          t("calendar.retry"),
        ),
      );
    if (!events.length && !(failed && !this.feed.events.length))
      this.list.append(
        h(
          "p",
          { class: "mk-empty muted" },
          t(this.feed.status === "loading" ? "calendar.loading" : "calendar.empty"),
        ),
      );
    const next = nextEvent(events, now);
    for (const day of [...new Set(events.map(eventDay))].sort())
      this.list.append(
        h("h3", { class: "cal-day" }, dayName(day, now)),
        h(
          "ul",
          { class: "cal-events" },
          ...events.filter((e) => eventDay(e) === day).map((e) => this.row(e, now, e === next)),
        ),
      );
    if (this.feed.sources.length) this.list.append(this.sources());
  }

  private renderOpener(): void {
    const next = nextEvent(
      pickEvents(this.feed.events, { all: false, off: [] }, this.now()),
      this.now(),
    );
    this.opener.textContent = next
      ? t("calendar.next", { name: eventName(next), left: left(next, this.now()) })
      : t("calendar.title");
    this.opener.title = t("calendar.openHint");
  }

  private renderFilters(): void {
    const focused = this.filters.querySelector<HTMLElement>(":focus")?.dataset.filter;
    const chip = (id: string, label: string, on: boolean, next: CalendarFilter) =>
      h(
        "button",
        {
          type: "button",
          class: "cal-chip",
          "data-filter": id,
          "aria-pressed": String(on),
          onclick: () => this.setFilter(next),
        },
        label,
      );
    const { all, off } = this.filter;
    this.filters.replaceChildren(
      chip("high", t("calendar.high"), !all, { all: false, off }),
      chip("all", t("calendar.all"), all, { all: true, off }),
      ...CURRENCIES.map((c) => {
        const on = !off.includes(c);
        return chip(c, c, on, { all, off: on ? [...off, c] : off.filter((x) => x !== c) });
      }),
    );
    if (focused) this.filters.querySelector<HTMLElement>(`[data-filter="${focused}"]`)?.focus();
  }

  private setFilter(f: CalendarFilter): void {
    this.filter = f;
    try {
      localStorage.setItem(KEY, JSON.stringify(f));
    } catch {
      // not remembered this time
    }
    this.render();
  }

  private row(e: CalendarEvent, now: number, next: boolean): HTMLElement {
    const past = isPast(e, now);
    const notes = [
      e.currency,
      e.period,
      !e.time && t("calendar.noTime"),
      past ? t("calendar.released") : next && left(e, now),
    ].filter(Boolean);
    return h(
      "li",
      { class: "cal-event", "data-id": e.id, "data-past": past },
      h("span", { class: "cal-time" }, e.time ? clock(e.time) : "\u2013"),
      h(
        "span",
        { class: "cal-what" },
        h(
          "a",
          { href: e.url, target: "_blank", rel: "noopener noreferrer", class: "cal-name" },
          eventName(e),
        ),
        h("span", { class: "cal-meta muted" }, notes.join(" · ")),
      ),
      h("span", { class: "cal-impact", "data-impact": e.impact }, t(`calendar.impact.${e.impact}`)),
    );
  }

  private sources(): HTMLElement {
    return h(
      "p",
      { class: "cal-sources muted" },
      t("calendar.sources"),
      " ",
      ...this.feed.sources.flatMap((s, i) => [
        i ? ", " : "",
        h("a", { href: s.url, target: "_blank", rel: "noopener noreferrer" }, s.name),
        ` (${s.license})`,
      ]),
      ".",
    );
  }
}
