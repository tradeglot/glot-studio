// Studio on a phone: view and run only. Below the phone breakpoint the workspace becomes one
// column with Code, Chart and Report views, the editor turns read-only, drag handles and the
// activity bar go away, and a dock at the bottom keeps Run, Backtest, an AI explanation and
// a share link to open the project on a computer. The Account view holds the Account section
// (connections, settings) in any role; `#trade/account…` addresses open it, as the phone app
// links there. Wider screens are not touched.
import { t } from "../i18n";
import type { Workspace } from "../workspace/workspace";
import { clear, h } from "./dom";
import type { Layout } from "./layout";
import { nodeOffered } from "./node/offer";
import { NODE_HASH } from "./node/sections";
import type { Panel } from "./panel";
import { HASH_PREFIX, sectionFromHash } from "./trader-sections";

export type PhoneView = "code" | "chart" | "report" | "account";

/** Same width as the existing phone rules in the style sheets. */
export const PHONE_QUERY = "(max-width: 700px)";

/** True while the Studio uses the phone layout (view and run only). */
export const isPhone = (): boolean => window.matchMedia(PHONE_QUERY).matches;

const VIEWS: readonly PhoneView[] = ["code", "chart", "report", "account"];

const accountHash = (): boolean => sectionFromHash(location.hash) === "account";

export interface PhoneActions {
  /** Turns read-only on or off (the caller keeps other reasons, like a shared link). */
  readOnly: (on: boolean) => void;
  run: () => void;
  backtest: () => void;
  explain: () => void;
  send: () => void;
  /** The chart was shown again and should redraw at its new size. */
  chartShown: () => void;
  /** Shows or leaves the Account section, whatever the role is. */
  account: (on: boolean) => void;
}

export interface Phone {
  active: () => boolean;
  show: (view: PhoneView) => void;
}

export function mountPhone(
  layout: Layout,
  panel: Panel,
  ws: Workspace,
  actions: PhoneActions,
): Phone {
  const media = window.matchMedia(PHONE_QUERY);
  let view: PhoneView = "code";
  // The file picker stands in for the explorer and the editor tabs, which a phone hides.
  const file = h("select", {
    class: "phone-file",
    "aria-label": t("phone.file"),
    onchange: () => ws.open(file.value),
  });
  const syncFiles = () => {
    clear(file);
    for (const f of ws.files.keys())
      if (f.endsWith(".glot")) file.append(h("option", { value: f, selected: f === ws.active }, f));
  };
  ws.onChange(syncFiles);
  syncFiles();
  const tabs = VIEWS.map((v) =>
    h(
      "button",
      {
        type: "button",
        class: "phone-tab",
        role: "tab",
        "data-phone-view": v,
        onclick: () => show(v),
      },
      t(`phone.view.${v}` as const),
    ),
  );
  const bar = h(
    "div",
    { class: "phone-bar" },
    h(
      "div",
      { class: "phone-head" },
      file,
      h("span", { class: "badge phone-badge", title: t("phone.notice") }, t("phone.viewOnly")),
    ),
    h(
      "div",
      { class: "phone-tabs" },
      h("div", { role: "tablist", "aria-label": t("phone.views") }, ...tabs),
      // Phones have no role switch, so the Node workspace is one tap away here.
      nodeOffered() ? h("a", { class: "phone-tab", href: NODE_HASH }, t("role.node")) : "",
    ),
  );
  const button = (action: string, label: string, cls: string, onclick: () => void) =>
    h(
      "button",
      { type: "button", class: `btn ${cls}`, "data-phone-action": action, onclick },
      label,
    );
  const dock = h(
    "div",
    { class: "phone-dock" },
    h("p", { class: "phone-notice" }, t("phone.notice")),
    h(
      "div",
      { class: "phone-actions" },
      button("run", t("phone.run"), "", () => {
        show("chart");
        actions.run();
      }),
      button("backtest", t("phone.backtest"), "btn-primary", actions.backtest),
      button("explain", t("phone.explain"), "btn-ghost", actions.explain),
      button("send", t("phone.send"), "btn-ghost", actions.send),
    ),
  );
  layout.workbench.before(bar);
  layout.workbench.after(dock);

  // A finished backtest shows its report.
  const onShow = panel.onShow;
  panel.onShow = (id) => {
    onShow(id);
    if (media.matches && id === "backtest") show("report");
  };

  /** The Account view has an address; the other views give it up, so a reload stays on them. */
  function setAddress(next: PhoneView): void {
    if (next === "account") {
      if (accountHash() || (location.hash && !location.hash.startsWith(HASH_PREFIX))) return;
      history.replaceState(history.state, "", `${HASH_PREFIX}account`);
    } else if (accountHash())
      history.replaceState(history.state, "", location.pathname + location.search);
  }

  function show(next: PhoneView): void {
    view = next;
    setAddress(next);
    actions.account(next === "account");
    layout.root.dataset.phoneView = next;
    for (const b of tabs) {
      const on = b.dataset.phoneView === next;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", String(on));
    }
    if (next === "chart") requestAnimationFrame(() => actions.chartShown());
  }

  function apply(): void {
    const on = media.matches;
    layout.root.classList.toggle("phone", on);
    bar.hidden = !on;
    dock.hidden = !on;
    actions.readOnly(on);
    if (on) show(accountHash() ? "account" : view);
    else {
      delete layout.root.dataset.phoneView;
      actions.account(false);
    }
  }

  media.addEventListener("change", apply);
  window.addEventListener("hashchange", () => {
    if (media.matches && accountHash()) show("account");
  });
  apply();
  return { active: () => media.matches, show };
}
