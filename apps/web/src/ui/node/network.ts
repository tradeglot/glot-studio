// The Glot AI network (`#node/network`): how many machines share, how that grew, which countries they are in, and
// what this person gave. Totals only; the server never names a machine, a person or a country with few machines.
import { getLang, t } from "../../i18n";
import { readNetwork, readPoints, type Network, type Points } from "../../trader/machines";
import { h } from "../dom";
import { card, tile } from "../portfolio/parts";
import { LiveView } from "./live";
import { MAP, WHERE, islands, land, place } from "./world";

const n = (x: number): string => x.toLocaleString("en-US");
const locale = () => (getLang() === "vi" ? "vi-VN" : "en-US");
const day = (at: number) =>
  new Date(at).toLocaleDateString(locale(), { day: "numeric", month: "short", timeZone: "UTC" });

function svg(tag: string, attrs: Record<string, string | number>, ...children: Node[]): SVGElement {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

/** The top of the scale: a round number whose half is whole, never under 4. */
export function scaleTop(max: number): number {
  const unit = 10 ** Math.floor(Math.log10(Math.max(max, 4)));
  return [1, 2, 3, 4, 6, 8, 10]
    .map((k) => k * unit)
    .find((v) => v >= max && v >= 4 && v % 2 === 0)!;
}

function growth(weeks: Network["weeks"]): HTMLElement {
  const c = card("node-growth", t("node.net.growth"));
  const top = scaleTop(Math.max(...weeks.map((w) => w.machines)));
  const at = (i: number, v: number) =>
    `${((i / (weeks.length - 1)) * 600).toFixed(1)} ${(4 + (1 - v / top) * 152).toFixed(1)}`;
  const line = `M${weeks.map((w, i) => at(i, w.machines)).join("L")}`;
  const first = weeks[0]!;
  const last = weeks.at(-1)!;
  const say = t("node.net.growthSay", {
    from: n(first.machines),
    start: day(first.start),
    to: n(last.machines),
  });
  const plot = svg(
    "svg",
    { viewBox: "0 0 600 160", preserveAspectRatio: "none", role: "img", "aria-label": say },
    svg("path", { class: "node-grid", d: "M0 4H600M0 80H600M0 156H600" }),
    svg("path", { class: "node-line", d: line }),
  );
  c.body.append(
    h(
      "div",
      { class: "node-plot" },
      h(
        "div",
        { class: "node-scale", "aria-hidden": "true" },
        ...[top, top / 2, 0].map((v) => h("span", {}, Number.isInteger(v) ? n(v) : "")),
      ),
      plot,
      h(
        "div",
        { class: "node-dates", "aria-hidden": "true" },
        h("span", {}, day(first.start)),
        h("span", {}, t("node.net.thisWeek", { n: n(last.machines) })),
      ),
    ),
    h("p", { class: "muted" }, t("node.net.growthNote")),
  );
  return c.el;
}

function mine(p: Points): HTMLElement {
  const c = card("node-mine", t("node.net.mine"));
  const row = (label: string, value: string) =>
    h("div", {}, h("dt", {}, label), h("dd", {}, value));
  c.body.append(
    h(
      "dl",
      { class: "node-rows" },
      row(t("node.net.mineHours"), n(p.week.hours)),
      row(t("node.net.mineJobs"), n(p.week.jobs)),
      row(t("node.net.minePoints"), `+${n(p.week.points)}`),
    ),
  );
  return c.el;
}

function map(d: Network): HTMLElement {
  const c = card("node-where", t("node.net.where"));
  const names = new Intl.DisplayNames([locale()], { type: "region" });
  const most = Math.max(1, ...d.places.map((p) => p.machines));
  const marks = d.places
    .filter((p) => WHERE[p.country])
    .map((p) => {
      const [cx, cy] = place(...(WHERE[p.country] as [number, number]));
      return svg("circle", {
        class: "node-mark",
        cx,
        cy,
        r: 6 + 14 * Math.sqrt(p.machines / most),
      });
    });
  const row = (name: string, count: number) =>
    h("li", {}, h("span", {}, name), h("b", {}, n(count)));
  c.body.append(
    svg(
      "svg",
      { class: "node-map", viewBox: `0 0 ${MAP.width} ${MAP.height}`, "aria-hidden": "true" },
      svg("path", { class: "node-land", d: land() }),
      svg("path", { class: "node-land node-isles", d: islands() }),
      ...marks,
    ) as unknown as HTMLElement,
    h(
      "ul",
      { class: "node-places" },
      ...d.places.map((p) => row(names.of(p.country) ?? p.country, p.machines)),
      d.elsewhere ? row(t("node.net.elsewhere"), d.elsewhere) : null,
    ),
    h("p", { class: "muted" }, t("node.net.whereNote", { few: n(d.few) })),
  );
  return c.el;
}

function steps(): HTMLElement {
  return h(
    "section",
    { "aria-labelledby": "node-steps" },
    h("h3", { id: "node-steps", class: "node-sub" }, t("node.steps")),
    h(
      "ol",
      { class: "node-steps" },
      ...([1, 2, 3] as const).map((i) =>
        h(
          "li",
          { class: "pf-card" },
          h("b", {}, t(`node.step.${i}`)),
          h(
            "span",
            { class: "ac-badge", "data-state": i === 1 ? "linked" : "muted" },
            t(`node.step.${i}.when`),
          ),
          h("p", {}, t(`node.step.${i}.text`)),
        ),
      ),
    ),
  );
}

export class NetworkView extends LiveView<{ net: Network; points: Points }> {
  protected async load(): Promise<{ net: Network; points: Points }> {
    const [net, points] = await Promise.all([readNetwork(), readPoints()]);
    return { net, points };
  }

  protected draw({ net, points }: { net: Network; points: Points }): (Node | null)[] {
    const online = tile("online", "node.net.online");
    online.set(n(net.machines.online), t("node.net.onlineNote", { n: n(net.machines.total) }));
    const work = tile("work", "node.net.work");
    work.set(
      n(net.work.done),
      net.work.percent === null
        ? t("node.net.workNone")
        : t("node.net.workNote", { n: net.work.percent }),
    );
    return [
      h("div", { class: "pf-tiles" }, online.el, work.el),
      h("div", { class: "node-two" }, growth(net.weeks), mine(points)),
      map(net),
      steps(),
    ];
  }
}
