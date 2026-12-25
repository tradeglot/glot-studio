// Glot points (`#node/points`): a count of shared work, kept for AI use later. Never money, so no
// currency, no price and no gold label here.
import { getLang, t, type MessageKey } from "../../i18n";
import { readPoints, type Points } from "../../trader/machines";
import { h } from "../dom";
import { card, tile } from "../portfolio/parts";
import { LiveView } from "./live";

const n = (x: number): string => x.toLocaleString("en-US");

function table(heads: MessageKey[], rows: string[][]): HTMLElement {
  return h(
    "table",
    { class: "ac-table" },
    h("thead", {}, h("tr", {}, ...heads.map((k) => h("th", { scope: "col" }, t(k))))),
    h("tbody", {}, ...rows.map((r) => h("tr", {}, ...r.map((v) => h("td", {}, v))))),
  );
}

const day = (at: number) =>
  new Date(at).toLocaleDateString(getLang() === "vi" ? "vi-VN" : "en-US", {
    day: "numeric",
    month: "short",
  });

function tiles(p: Points): HTMLElement {
  const free = tile("free", "mach.points.free");
  free.set(n(p.points), t("mach.points.freeNote", { n: n(p.points * 1000) }));
  const held = tile("held", "mach.points.held");
  held.set(n(p.held), t("mach.points.heldNote"));
  const week = tile("week", "mach.points.week");
  week.set(
    `+${n(p.week.points)}`,
    t("mach.points.weekNote", { hours: n(p.week.hours), jobs: n(p.week.jobs) }),
  );
  return h("div", { class: "pf-tiles" }, free.el, p.held ? held.el : null, week.el);
}

export class PointsView extends LiveView<Points> {
  protected load(): Promise<Points> {
    return readPoints();
  }

  protected draw(p: Points): (Node | null)[] {
    const waiting = card("mach-waiting", t("mach.points.waiting"));
    waiting.body.append(
      table(
        ["mach.points.machine", "mach.points.days", "mach.points.jobs", "mach.points.right"],
        p.waiting.map((w) => [
          w.name,
          `${n(w.days)} / ${n(p.rule.days)}`,
          `${n(w.jobs)} / ${n(p.rule.jobs)}`,
          `${n(w.percent)}% / ${n(p.rule.percent)}%`,
        ]),
      ),
    );
    const recent = card("mach-recent", t("mach.points.recent"));
    recent.body.append(
      p.recent.length
        ? table(
            ["mach.points.day", "mach.points.what", "mach.points.count"],
            p.recent.map((r) => [
              day(r.at),
              t(`mach.kind.${r.kind}` as MessageKey, { n: n(r.count) }),
              `${r.points > 0 ? "+" : ""}${n(r.points)}`,
            ]),
          )
        : h("p", { class: "muted" }, t("mach.points.none")),
    );
    return [
      tiles(p),
      h("p", { class: "muted" }, t("mach.points.later")),
      p.waiting.length ? waiting.el : null,
      recent.el,
      h("p", { class: "muted" }, t("mach.points.how")),
    ];
  }
}
