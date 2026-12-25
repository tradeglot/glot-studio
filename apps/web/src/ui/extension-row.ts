// One extension in the list: a line with its name, summary and state (or Install), which opens to
// show what it adds, what it may access, its facts and its actions.
import type { ExtensionManager } from "../extensions/manager";
import { permissionList, type Manifest } from "../extensions/manifest";
import { loadActiveTheme } from "../extensions/registry";
import { contributionList } from "../extensions/search";
import { t } from "../i18n";
import { h } from "./dom";
import { askConsent, permissionItems } from "./extension-consent";

export interface RowDeps {
  mgr: ExtensionManager;
  /** Runs an action and shows its error, if any. */
  act: (work: () => Promise<void> | void) => Promise<void>;
  /** Opens this extension's details, or closes them all with null. */
  show: (id: string | null) => void;
}

export function button(
  label: string,
  action: string,
  onclick: () => void,
  primary = false,
): HTMLElement {
  return h(
    "button",
    {
      type: "button",
      class: primary ? "btn btn-small btn-primary" : "btn btn-small",
      "data-action": action,
      onclick,
    },
    label,
  );
}

export function extensionRow(m: Manifest, open: boolean, deps: RowDeps): HTMLElement {
  const { id, name, description } = m.extension;
  const detailId = `ext-detail-${id}`;
  return h(
    "li",
    { class: open ? "ext-row open" : "ext-row", "data-ext": id },
    h(
      "div",
      { class: "ext-line" },
      h(
        "button",
        {
          type: "button",
          class: "ext-open",
          "data-action": "ext-open",
          "aria-expanded": String(open),
          "aria-controls": open ? detailId : null,
          onclick: () => deps.show(open ? null : id),
        },
        h("span", { class: "ext-chevron", "aria-hidden": "true" }),
        h(
          "span",
          { class: "ext-text" },
          h("span", { class: "ext-name", title: name }, name),
          open ? null : h("span", { class: "ext-summary" }, description),
        ),
      ),
      stateOrInstall(m, deps),
    ),
    open ? details(m, detailId, deps) : null,
  );
}

function installButton(m: Manifest, update: boolean, { mgr, act, show }: RowDeps): HTMLElement {
  const id = m.extension.id;
  const el = button(
    update ? t("ext.update") : t("ext.install"),
    update ? "ext-update" : "ext-install",
    () =>
      void act(async () => {
        if (!(await askConsent(m, t(update ? "ext.consent.update" : "ext.consent.title")))) return;
        // Its commands and themes are in the details, so they open with the install.
        show(id);
        await mgr.install(id);
      }),
    update,
  );
  el.setAttribute("aria-label", `${el.textContent}: ${m.extension.name}`);
  return el;
}

function stateOrInstall(m: Manifest, deps: RowDeps): HTMLElement {
  const { mgr } = deps;
  const id = m.extension.id;
  const mine = mgr.mine(id);
  const error = mgr.errors.get(id);
  const state = (text: string, cls = "") => h("span", { class: `ext-state ${cls}`.trim() }, text);
  if (error === "revoked" || mgr.entry(id)?.revoked)
    return state(t("ext.state.revoked"), "problem");
  if (!mine) return installButton(m, false, deps);
  if (error === "consent") return state(t("ext.state.consent"), "problem");
  if (error) return state(t("ext.state.failed"), "problem");
  if (!mine.enabled) return state(t("ext.off"));
  return mgr.host.isRunning(id) ? state(t("ext.running"), "ext-running") : state(t("ext.on"));
}

function details(m: Manifest, detailId: string, deps: RowDeps): HTMLElement {
  const { mgr } = deps;
  const { id, version, publisher, license, description } = m.extension;
  const error = mgr.errors.get(id);
  const revoked = error === "revoked" || mgr.entry(id)?.revoked;
  const actions = mgr.mine(id) ? installedActions(m, deps) : [];
  const facts: [string, string][] = [
    [t("ext.fact.version"), version],
    [t("ext.fact.publisher"), publisher],
    [t("ext.fact.license"), license],
    [t("ext.fact.id"), id],
  ];
  return h(
    "div",
    { class: "ext-detail", id: detailId },
    h("p", {}, description),
    mgr.isLocal(id) ? h("p", {}, h("span", { class: "ext-local" }, t("ext.local"))) : null,
    revoked ? h("p", { class: "dialog-error" }, t("ext.revoked")) : null,
    error && !revoked && error !== "consent"
      ? h("p", { class: "dialog-error" }, t("ext.failed", { error }))
      : null,
    h("h4", {}, t("ext.adds")),
    h(
      "ul",
      {},
      ...contributionList(m).map(({ kind, item }) =>
        h("li", {}, `${t(`ext.kind.${kind}`)}: ${item.title}`),
      ),
    ),
    h("h4", {}, t("ext.access")),
    permissionList(m).length ? permissionItems(m) : h("p", {}, t("ext.consent.none")),
    h("dl", { class: "ext-facts" }, ...facts.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])),
    actions.length ? h("div", { class: "ext-actions" }, ...actions) : null,
  );
}

/** What it can do now (commands, themes) first, then turning it off and removing it. */
function installedActions(m: Manifest, deps: RowDeps): HTMLElement[] {
  const { mgr, act } = deps;
  const id = m.extension.id;
  const mine = mgr.mine(id)!;
  const update = mgr.errors.get(id) === "consent" ? [installButton(m, true, deps)] : [];
  const commands = mgr.host
    .contributions("command")
    .filter((c) => c.ext === id)
    .map((c) =>
      button(
        c.title,
        "ext-command",
        () => void act(async () => void (await mgr.host.invoke(id, "command", c.id, null))),
      ),
    );
  const active = loadActiveTheme();
  const themes = (mine.enabled ? (m.contributes.themes ?? []) : []).map((th) => {
    const on = active?.ext === id && active.id === th.id;
    return button(
      on ? t("ext.themeOff") : t("ext.themeUse", { title: th.title }),
      "ext-theme",
      () => void act(() => mgr.useTheme(id, on ? null : th.id)),
    );
  });
  return [
    ...update,
    ...commands,
    ...themes,
    button(
      mine.enabled ? t("ext.disable") : t("ext.enable"),
      "ext-toggle",
      () => void act(() => mgr.setEnabled(id, !mine.enabled)),
    ),
    button(t("ext.uninstall"), "ext-uninstall", () => void act(() => mgr.uninstall(id))),
  ];
}
