// The Node workspace: the person's machines, the network and their points. Loaded only when its role is
// chosen (`mount.ts`). The section is in the address (`#node/<section>`).
import "../../styles/node.css";
import { getLang, t } from "../../i18n";
import { h } from "../dom";
import { icon } from "../layout";
import { givingOpen } from "../../trader/phrases";
import { ContributeView } from "./contribute";
import type { LiveView } from "./live";
import { MachinesView } from "./machines";
import { NetworkView } from "./network";
import { PointsView } from "./points";
import { NODE_HASH, SECTIONS, nodeSection, type NodeSection } from "./sections";

/** Vision, benefits and rules of the network, on the website in the person's language. */
const rulesUrl = () => `https://tradeglot.com/${getLang() === "vi" ? "vi/" : ""}local/rules/`;

export interface Workspace {
  root: HTMLElement;
  /** Shows the section the address names, or the last one. */
  open: () => void;
  /** Stops reading while another role is on the screen. */
  close: () => void;
}

export function mountWorkspace(leave: () => void): Workspace {
  const views: Record<NodeSection, LiveView<unknown>> = {
    machines: new MachinesView(),
    network: new NetworkView(),
    points: new PointsView(),
    contribute: new ContributeView(),
  };
  let current: NodeSection = "machines";
  const title = h("h2", {});
  const intro = h("p", { class: "muted" });
  const items = SECTIONS.map((s) =>
    h(
      "button",
      {
        type: "button",
        class: "trader-rail-item",
        "data-node": s.id,
        // Offered only once the server says people may give sentences.
        hidden: s.id === "contribute",
        onclick: () => go(s.id),
      },
      icon(s.icon),
      h("span", { class: "trader-rail-label" }, t(`node.section.${s.id}`)),
    ),
  );
  const main = h(
    "main",
    { class: "node-main", tabindex: 0 },
    h(
      "button",
      { type: "button", class: "btn node-leave", "data-action": "node-leave", onclick: leave },
      `← ${t("node.leave")}`,
    ),
    h("div", { class: "node-head" }, title, intro),
    ...Object.values(views).map((v) => v.el),
    h(
      "p",
      { class: "node-rules" },
      h("a", { href: rulesUrl(), target: "_blank", rel: "noopener" }, t("node.rules")),
    ),
  );
  const root = h(
    "div",
    { class: "node-view" },
    h("nav", { class: "node-rail", "aria-label": t("node.rail") }, ...items),
    main,
  );

  void givingOpen().then((open) => {
    for (const b of items) if (b.dataset.node === "contribute") b.hidden = !open;
  });

  function draw(): void {
    title.textContent = t(`node.section.${current}`);
    intro.textContent = t(`node.intro.${current}`);
    for (const b of items) {
      if (b.dataset.node === current) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    }
    for (const [id, v] of Object.entries(views)) {
      v.el.hidden = id !== current;
      v.show(id === current);
    }
    main.scrollTop = 0;
  }

  function go(section: NodeSection): void {
    current = section;
    const want = section === "machines" ? NODE_HASH : `${NODE_HASH}/${section}`;
    if (location.hash !== want) history.pushState(history.state, "", want);
    draw();
  }

  return {
    root,
    open: () => {
      const at = nodeSection(location.hash);
      if (!at) return go(current);
      current = at;
      draw();
    },
    close: () => Object.values(views).forEach((v) => v.show(false)),
  };
}
