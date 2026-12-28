// Builds the side panel: header, the Chart, Signals, Risk and Alerts tabs, and the sheets over them.
import "./panel.css";
import { makeT, pickLang, type MessageKey } from "../i18n";
import { load } from "../storage";
import { addView } from "./add-view";
import { AlertsView } from "./alerts-view";
import { ChartView } from "./chart-view";
import { h } from "./dom";
import { Header } from "./header";
import { Model } from "./model";
import { RiskView } from "./risk-view";
import { settingsView } from "./settings-view";
import { SignalsView } from "./signals-view";
import { watchPage } from "./tab";

const dark = matchMedia("(prefers-color-scheme: dark)");
const theme = () => (document.documentElement.dataset.theme = dark.matches ? "dark" : "light");
theme();
dark.addEventListener("change", theme);

async function main(): Promise<void> {
  const saved = await load();
  const lang = pickLang(saved.lang, navigator.languages);
  const t = makeT(lang);
  document.documentElement.lang = lang;

  const model = new Model(saved);
  const header = new Header(model, t);
  const chart = new ChartView(model, t, (edit) =>
    openSheet("add.title", (close) => addView(model, t, close, edit)),
  );
  const signals = new SignalsView(model, t);
  const risk = new RiskView(model, t);
  const alerts = new AlertsView(model, t, lang);

  const views = { chart, signals, risk, alerts };
  const ids = Object.keys(views) as (keyof typeof views)[];
  const panes = ids.map((id) => {
    const pane = h("div", { id: `pane-${id}`, role: "tabpanel", "aria-labelledby": `tab-${id}` });
    pane.append(views[id].el);
    return pane;
  });
  const tabs = ids.map((id) =>
    h(
      "button",
      {
        type: "button",
        role: "tab",
        id: `tab-${id}`,
        "aria-controls": `pane-${id}`,
        onclick: () => select(id),
      },
      t(`tab.${id}` as MessageKey),
    ),
  );
  const select = (id: keyof typeof views, focus = false) => {
    ids.forEach((other, k) => {
      const on = other === id;
      tabs[k]!.setAttribute("aria-selected", String(on));
      tabs[k]!.tabIndex = on ? 0 : -1;
      panes[k]!.hidden = !on;
      if (on && focus) tabs[k]!.focus();
    });
    signals.show(id === "signals");
  };
  const strip = h(
    "div",
    { role: "tablist", class: "tabs", "aria-label": "TradeGlot Lens" },
    ...tabs,
  );
  strip.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const now = tabs.findIndex((b) => b.getAttribute("aria-selected") === "true");
    select(ids[(now + step + ids.length) % ids.length]!, true);
  });

  const main = h("main", {}, header.el, strip, ...panes);
  const sheet = h("main", { class: "sheet", hidden: true });
  let opener: Element | null = null;
  function openSheet(title: MessageKey, build: (close: () => void) => HTMLElement): void {
    opener = document.activeElement;
    const back = h(
      "button",
      { type: "button", class: "small", onclick: closeSheet },
      `‹ ${t("app.back")}`,
    );
    sheet.replaceChildren(
      h("div", { class: "sheet-head" }, back, h("h1", {}, t(title))),
      build(closeSheet),
    );
    sheet.hidden = false;
    main.hidden = true;
    back.focus();
  }
  function closeSheet(): void {
    sheet.hidden = true;
    main.hidden = false;
    sheet.replaceChildren();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    chart.draw();
  }
  document.addEventListener("keydown", (e) => e.key === "Escape" && !sheet.hidden && closeSheet());

  const where = h("span", { class: "where muted" });
  document.getElementById("app")!.append(
    h(
      "header",
      { class: "top" },
      h("img", { src: "brand/mark.svg", alt: "", width: "24", height: "24" }),
      h("strong", {}, "TradeGlot Lens"),
      where,
      h(
        "button",
        {
          type: "button",
          class: "small",
          onclick: () => openSheet("app.settings", () => settingsView(saved, t)),
        },
        t("app.settings"),
      ),
    ),
    main,
    sheet,
    h("footer", { class: "muted" }, t("app.risk")),
  );

  model.onChange((c) => {
    if (c === "view") {
      const site = model.page?.site;
      const reading = model.pageMarket !== null && site;
      where.textContent = reading
        ? t("site.on", { site: site.name })
        : model.pair
          ? t("site.manual")
          : "";
      header.update();
      chart.update();
      signals.update();
      risk.update();
      alerts.update();
    } else if (c === "price") {
      header.updatePrice();
      chart.draw();
      risk.updatePrice();
    } else {
      chart.draw();
      chart.rows();
      alerts.updateSignals();
    }
  });
  select("chart");
  watchPage((p) => model.setPage(p));
  await model.start();
}

void main();
