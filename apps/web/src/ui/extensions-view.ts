// Extensions tab of the explorer (design §4.6, Extensions): the reviewed registry, install with a
// permission consent screen, enable or disable, update, uninstall, run commands and use themes.
import type { ExtensionManager } from "../extensions/manager";
import { permissionList, type Manifest } from "../extensions/manifest";
import { loadActiveTheme } from "../extensions/registry";
import { t } from "../i18n";
import { clear, h } from "./dom";

/** The consent screen: every permission, then Install or Cancel. */
export function askConsent(m: Manifest, title: string): Promise<boolean> {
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
        h("p", {}, perms.length ? t("ext.consent.asks") : t("ext.consent.none")),
        h(
          "ul",
          { class: "ext-perms" },
          ...perms.map((p) =>
            h(
              "li",
              {},
              t(`ext.perm.${p.key}`),
              p.detail ? h("span", { class: "mono" }, ` ${p.detail}`) : "",
            ),
          ),
        ),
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

export function extensionsView(mgr: ExtensionManager): HTMLElement {
  const list = h("div", { class: "ext-list" });
  const status = h("p", { class: "muted ext-status", role: "status" });
  const act = async (work: () => Promise<void> | void) => {
    status.textContent = "";
    try {
      await work();
    } catch (e) {
      status.textContent = e instanceof Error ? e.message : String(e);
    }
  };
  const btn = (label: string, action: string, onclick: () => void, primary = false) =>
    h(
      "button",
      {
        type: "button",
        class: primary ? "btn btn-small btn-primary" : "btn btn-small",
        "data-action": action,
        onclick,
      },
      label,
    );

  const card = (m: Manifest) => {
    const id = m.extension.id;
    const mine = mgr.mine(id);
    const running = mgr.host.isRunning(id);
    const error = mgr.errors.get(id);
    const actions: HTMLElement[] = [];
    if (!mine) {
      actions.push(
        btn(
          t("ext.install"),
          "ext-install",
          () =>
            void act(async () => {
              if (await askConsent(m, t("ext.consent.title"))) await mgr.install(id);
            }),
          true,
        ),
      );
    } else {
      if (error === "consent")
        actions.push(
          btn(
            t("ext.update"),
            "ext-update",
            () =>
              void act(async () => {
                if (await askConsent(m, t("ext.consent.update"))) await mgr.install(id);
              }),
            true,
          ),
        );
      actions.push(
        btn(
          mine.enabled ? t("ext.disable") : t("ext.enable"),
          "ext-toggle",
          () => void act(() => mgr.setEnabled(id, !mine.enabled)),
        ),
        btn(t("ext.uninstall"), "ext-uninstall", () => void act(() => mgr.uninstall(id))),
      );
    }
    const commands = mgr.host
      .contributions("command")
      .filter((c) => c.ext === id)
      .map((c) =>
        btn(
          c.title,
          "ext-command",
          () => void act(async () => void (await mgr.host.invoke(id, "command", c.id, null))),
        ),
      );
    const active = loadActiveTheme();
    const themes = mine?.enabled
      ? (m.contributes.themes ?? []).map((th) => {
          const on = active?.ext === id && active.id === th.id;
          return btn(
            on ? t("ext.themeOff") : t("ext.themeUse", { title: th.title }),
            "ext-theme",
            () => void act(() => mgr.useTheme(id, on ? null : th.id)),
          );
        })
      : [];
    return h(
      "div",
      { class: "ext-card", "data-ext": id },
      h(
        "div",
        { class: "ext-title" },
        h("strong", {}, m.extension.name),
        mgr.isLocal(id) ? h("span", { class: "ext-local" }, t("ext.local")) : "",
        h("span", { class: "muted" }, ` ${m.extension.version} · ${m.extension.publisher}`),
      ),
      h("p", { class: "muted" }, m.extension.description),
      error && error !== "consent"
        ? h(
            "p",
            { class: "dialog-error" },
            error === "revoked" ? t("ext.revoked") : t("ext.failed", { error }),
          )
        : "",
      mine?.enabled && running ? h("p", { class: "ext-running muted" }, t("ext.running")) : "",
      h("div", { class: "ext-actions" }, ...actions, ...commands, ...themes),
    );
  };

  const render = () => {
    clear(list);
    if (!mgr.entries.length) list.append(h("p", { class: "muted" }, t("ext.empty")));
    for (const e of mgr.entries) list.append(card(e.manifest));
  };
  // A folder under development. The input is made fresh so picking the same folder reads it again.
  const loadFolder = () => {
    const input = h("input", { type: "file" });
    input.webkitdirectory = true;
    input.addEventListener(
      "change",
      () =>
        void act(async () => {
          const { byPath, readFolder } = await import("../extensions/local");
          const entry = await readFolder(byPath(input.files ?? []));
          if (await askConsent(entry.manifest, t("ext.local.title"))) await mgr.installLocal(entry);
        }),
    );
    input.click();
  };
  mgr.onChange(render);
  render();
  return h(
    "div",
    { class: "ext-view" },
    h("div", { class: "explorer-head" }, h("h2", {}, t("ext.title"))),
    h("p", { class: "muted ext-note" }, t("ext.note")),
    status,
    list,
    h(
      "div",
      { class: "ext-dev" },
      h("p", { class: "muted" }, t("ext.local.note")),
      btn(t("ext.local.load"), "ext-load-folder", loadFolder),
    ),
  );
}
