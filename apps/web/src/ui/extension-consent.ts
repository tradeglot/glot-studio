// What an extension may do, and the consent screen that asks before it is installed.
import { permissionList, type Manifest } from "../extensions/manifest";
import { t } from "../i18n";
import { h } from "./dom";

/** One line per permission the extension asks for. */
export function permissionItems(m: Manifest): HTMLElement {
  return h(
    "ul",
    { class: "ext-perms" },
    ...permissionList(m).map((p) =>
      h(
        "li",
        {},
        t(`ext.perm.${p.key}`),
        p.detail ? h("span", { class: "mono" }, ` ${p.detail}`) : "",
      ),
    ),
  );
}

/** The consent screen: every permission, then Install or Cancel. */
export function askConsent(m: Manifest, title: string, warning = ""): Promise<boolean> {
  return new Promise((resolve) => {
    const perms = permissionList(m);
    const d = h(
      "dialog",
      { class: "dialog ext-consent", "aria-labelledby": "ext-consent-title" },
      h(
        "form",
        { method: "dialog" },
        h("h2", { id: "ext-consent-title" }, title),
        h("p", {}, `${m.extension.name} ${m.extension.version} · ${m.extension.publisher}`),
        h("p", { class: "muted" }, m.extension.description),
        warning ? h("p", { class: "ext-warning" }, warning) : "",
        h("p", {}, perms.length ? t("ext.consent.asks") : t("ext.consent.none")),
        permissionItems(m),
        h("p", { class: "muted" }, t("ext.consent.never")),
        h(
          "div",
          { class: "dialog-actions" },
          h("button", { class: "btn", value: "cancel" }, t("ext.cancel")),
          h(
            "button",
            { class: "btn btn-primary", value: "ok", "data-action": "ext-consent-ok" },
            t("ext.install"),
          ),
        ),
      ),
    );
    d.addEventListener("close", () => {
      resolve(d.returnValue === "ok");
      d.remove();
    });
    document.body.append(d);
    d.showModal();
  });
}
