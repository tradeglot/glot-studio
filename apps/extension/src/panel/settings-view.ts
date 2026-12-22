// The settings sheet: language, the sites Lens may read, and what leaves this computer.
import type { Lang, T } from "../i18n";
import { SITES } from "../sites";
import { save, type Saved } from "../storage";
import { h } from "./dom";
import { allow, disallow, isAllowed } from "./tab";

export function settingsView(saved: Saved, t: T): HTMLElement {
  const lang = h(
    "select",
    {
      onchange: () =>
        void save({ lang: (lang.value || null) as Lang | null }).then(() => location.reload()),
    },
    h("option", { value: "" }, t("settings.auto")),
    h("option", { value: "en", lang: "en" }, "English"),
    h("option", { value: "vi", lang: "vi" }, "Tiếng Việt"),
  );
  lang.value = saved.lang ?? "";

  const sites = SITES.map((s) => {
    const button = h("button", {
      type: "button",
      class: "small",
      onclick: () =>
        void (button.getAttribute("aria-pressed") === "true" ? disallow(s) : allow(s)).then(show),
    });
    const show = async () => {
      const on = await isAllowed(s);
      button.setAttribute("aria-pressed", String(on));
      button.setAttribute("aria-label", t("settings.siteToggle", { site: s.name }));
      button.textContent = t(on ? "settings.stop" : "settings.allow");
    };
    void show();
    return h("li", { class: "card row" }, h("strong", {}, s.name), button);
  });

  return h(
    "div",
    { class: "view" },
    h("label", { class: "field" }, h("span", {}, t("settings.language")), lang),
    h("h2", {}, t("settings.sites")),
    h("p", { class: "muted" }, t("settings.sitesHint")),
    h("ul", { class: "cards" }, ...sites),
    h("h2", {}, t("settings.privacy")),
    h("p", {}, t("settings.privacyText")),
    h(
      "p",
      { class: "row" },
      h(
        "a",
        {
          href: "https://github.com/tradeglot/glot-studio/tree/main/apps/extension",
          target: "_blank",
          rel: "noopener",
        },
        t("settings.source"),
      ),
      h(
        "span",
        { class: "muted" },
        t("settings.version", { v: chrome.runtime.getManifest().version }),
      ),
    ),
  );
}
