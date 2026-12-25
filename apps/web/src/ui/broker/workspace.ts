// The Broker workspace demo: rail, sections and assistant over made-up data. Loaded only when the
// demo is open (`mount.ts`). The section is in the address (`#broker/<section>`).
import "../../styles/broker.css";
import { BrokerDemo } from "../../broker/model";
import { t } from "../../i18n";
import { clear, h } from "../dom";
import { icon } from "../layout";
import { mountAssistant, type AssistantAsk } from "./assistant";
import { renderClients } from "./clients";
import { renderIntegrations } from "./integrations";
import { renderOverview } from "./overview";
import type { BrokerContext, Render } from "./parts";
import { renderProducts } from "./products";
import { renderProfile } from "./profile";
import { renderReports } from "./reports";
import { renderRisk } from "./risk";
import { BROKER_HASH, SECTIONS, brokerSection, type BrokerSection } from "./sections";

const RENDER: Record<BrokerSection, Render> = {
  overview: renderOverview,
  clients: renderClients,
  risk: renderRisk,
  products: renderProducts,
  integrations: renderIntegrations,
  reports: renderReports,
  profile: renderProfile,
};

/** Sections whose numbers follow a change made elsewhere, such as a notice sent by the assistant. */
const LIVE: ReadonlySet<BrokerSection> = new Set(["overview", "clients", "risk", "reports"]);

export interface Workspace {
  root: HTMLElement;
  /** Shows the section the address names, or the last one. */
  open: () => void;
}

export function mountWorkspace(leave: () => void): Workspace {
  const demo = new BrokerDemo();
  let current: BrokerSection = brokerSection(location.hash) ?? "overview";
  let view: string | undefined;
  const title = h("h2", {});
  const intro = h("p", { class: "bk-intro" });
  const body = h("div", { class: "bk-body" });
  const items = SECTIONS.map((s) =>
    h(
      "button",
      {
        type: "button",
        class: "trader-rail-item",
        "data-broker": s.id,
        onclick: () => go(s.id),
      },
      icon(s.icon),
      h("span", { class: "trader-rail-label" }, t(`broker.section.${s.id}`)),
    ),
  );
  const assistant = mountAssistant(
    demo,
    (s, v) => {
      // On a narrow window the column lies over the section it sends the person to.
      if (window.matchMedia("(max-width: 1100px)").matches) showAssistant(false);
      go(s, v);
    },
    () => {
      showAssistant(false);
      toggle.focus();
    },
  );
  const toggle = h(
    "button",
    {
      type: "button",
      class: "btn btn-small",
      "data-action": "broker-assistant",
      "aria-controls": "bk-assistant",
      onclick: () => showAssistant(assistant.root.hidden),
    },
    t("broker.ai.toggle"),
  );
  const main = h(
    "main",
    { class: "bk-main" },
    h(
      "div",
      { class: "bk-demo", role: "note" },
      h("b", {}, t("broker.demo.badge")),
      h("span", {}, t("broker.demo.text")),
      h(
        "button",
        { type: "button", class: "btn btn-small", "data-action": "broker-leave", onclick: leave },
        t("broker.demo.leave"),
      ),
    ),
    h("div", { class: "bk-head" }, h("div", {}, title, intro), toggle),
    body,
  );
  const root = h(
    "div",
    { class: "broker-view" },
    h("nav", { class: "bk-rail", "aria-label": t("broker.rail") }, ...items),
    main,
    assistant.root,
  );

  function showAssistant(on: boolean): void {
    assistant.root.hidden = !on;
    toggle.setAttribute("aria-expanded", String(on));
  }

  function ask(what: AssistantAsk): void {
    showAssistant(true);
    assistant.ask(what);
  }

  const ctx: BrokerContext = { demo, go, ask };

  function draw(): void {
    clear(body);
    title.textContent = t(`broker.section.${current}`);
    intro.textContent = t(`broker.intro.${current}`);
    for (const b of items) {
      if (b.dataset.broker === current) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    }
    RENDER[current](body, ctx, view);
  }

  function go(section: BrokerSection, start?: string): void {
    current = section;
    view = start;
    const want = section === "overview" ? BROKER_HASH : `${BROKER_HASH}/${section}`;
    if (location.hash !== want) history.pushState(history.state, "", want);
    draw();
    main.scrollTop = 0;
  }

  /** Draws again and puts the keyboard back on the control it was on. */
  function redraw(): void {
    if (!LIVE.has(current)) return;
    const at = document.activeElement;
    const key =
      at instanceof HTMLElement && body.contains(at) ? Object.entries(at.dataset)[0] : undefined;
    view = undefined;
    draw();
    if (!key) return;
    for (const el of body.querySelectorAll<HTMLElement>("input, button"))
      if (el.dataset[key[0]] === key[1]) return el.focus();
  }

  // A field reports its change before Tab moves the focus, so draw after that.
  demo.onChange(() => setTimeout(redraw, 0));
  const follow = () => {
    const at = brokerSection(location.hash);
    if (!at || at === current) return;
    current = at;
    view = undefined;
    draw();
  };
  window.addEventListener("popstate", follow);
  showAssistant(window.matchMedia("(min-width: 1280px)").matches);
  draw();
  return {
    root,
    open: () => {
      if (brokerSection(location.hash)) follow();
      else go(current, view);
    },
  };
}
