// Economic calendar: a button in the strip under the chart that names the next high-impact
// release, and the view it opens, a tab of the Markets section (days, figures, filters,
// sources). Times are the browser's. Published figures only, no forecasts; nothing here trades.
import { getLang, t, type MessageKey } from "../../i18n";
import { enCalendar } from "../../i18n/en-calendar";
import {
  CURRENCIES,
  eventDay,
  isPast,
  isWaiting,
  localDay,
  nextEvent,
  pickEvents,
  timeLeft,
  type CalendarEvent,
  type CalendarFeed,
  type CalendarFigure,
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

/** "2026-12" as "December 2026", "2026-Q4" as "Q4 2026". */
function referenceName(ref: string): string {
  const [year, part = ""] = ref.split("-");
  if (part.startsWith("Q")) return t("calendar.quarter", { q: part.slice(1), y: year! });
  return new Date(Number(year), Number(part) - 1, 1).toLocaleDateString(
    getLang() === "vi" ? "vi-VN" : "en-GB",
    { month: "long", year: "numeric" },
  );
}

const amount = (value: string, r: CalendarFigure) => `${value}${r.unit}`;

function figure(r: CalendarFigure, waiting: boolean): HTMLElement {
  const key = `calendar.figure.${r.id}`;
  const name = key in enCalendar ? t(key as MessageKey) : r.label;
  return h(
    "span",
    { class: "cal-figure" },
    `${name}: `,
    r.actual !== null && h("b", {}, amount(r.actual, r)),
    r.actual === null && waiting && t("calendar.waiting"),
    r.previous !== null &&
      h(
        "span",
        { class: "muted" },
        `${r.actual !== null || waiting ? " · " : ""}${t("calendar.previous", { v: amount(r.previous, r) })}`,
      ),
  );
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
  if (day === localDay(now - DAY)) return t("calendar.yesterday");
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
    onclick: () => this.onOpen(),
  });
  /** The opener was pressed; the Close button or Esc was used (`trader/market-wire.ts`). */
  onOpen: () => void = () => undefined;
  onClose: () => void = () => undefined;
  private filter = savedFilter();
  private past = false; // not remembered: the calendar opens on what comes next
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
          { type: "button", class: "btn btn-ghost mk-close", onclick: () => this.onClose() },
          t("market.close"),
        ),
      ),
      this.note,
      this.list,
    );
    this.el.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !e.defaultPrevented) this.onClose();
    });
    feed.subscribe(() => this.render());
    this.render();
  }

  open(): void {
    this.el.hidden = false;
    void this.feed.refresh();
    this.render();
  }

  close(): void {
    this.el.hidden = true;
  }

  /** Puts the focus on the first filter (after the opener was pressed). */
  focus(): void {
    this.filters.querySelector("button")?.focus();
  }

  render(): void {
    this.renderOpener();
    if (this.el.hidden) return;
    const now = this.now();
    this.renderFilters();
    const events = pickEvents(this.feed.events, { ...this.filter, past: this.past }, now);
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
          t(
            this.feed.status === "loading"
              ? "calendar.loading"
              : this.past
                ? "calendar.empty.past"
                : "calendar.empty",
          ),
        ),
      );
    const next = nextEvent(events, now);
    const days = [...new Set(events.map(eventDay))].sort();
    for (const day of this.past ? days.reverse() : days)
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
      h(
        "button",
        {
          type: "button",
          class: "cal-chip",
          "data-filter": "past",
          "aria-pressed": String(this.past),
          onclick: () => {
            this.past = !this.past;
            this.render();
          },
        },
        t("calendar.past"),
      ),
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
      e.reference ? referenceName(e.reference) : e.period,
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
        e.results &&
          h(
            "span",
            { class: "cal-figures" },
            ...e.results.map((r) => figure(r, isWaiting(e, now))),
          ),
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
