// The Account dialog: plan, sign-in methods (link GitHub or Google, passkeys),
// devices, cloud save, API tokens for glot-mcp, export and closing the account. Each section
// loads on its own, so one failing call leaves the rest usable.
import {
  AccountError,
  closeAccount,
  createToken,
  downloadExport,
  endSession,
  listIdentities,
  listPasskeys,
  listProjects,
  listSessions,
  listTokens,
  removePasskey,
  revokeToken,
  unlinkIdentity,
} from "../account/api";
import { returnUrl, signOut, userLabel, type AccountState } from "../account/account";
import { deleteFromCloud, linkedCloudId, openFromCloud, saveToCloud } from "../account/cloud";
import { addPasskey, passkeysSupported } from "../account/passkey";
import { t, type MessageKey } from "../i18n";
import type { Workspace } from "../workspace/workspace";
import { clear, h } from "./dom";

const fmtDate = (ms: number | null) =>
  ms
    ? new Date(ms).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })
    : t("account.never");
const fmtKb = (b: number) =>
  `${(b / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} KB`;

function errText(e: unknown): string {
  const code = e instanceof AccountError ? e.code : "";
  const known: Record<string, MessageKey> = {
    last_sign_in_method: "account.err.lastMethod",
    conflict: "account.err.conflict",
    storage_full: "account.err.storageFull",
    project_too_large: "account.err.tooLarge",
    too_many_tokens: "account.err.tooManyTokens",
  };
  return known[code] ? t(known[code]) : t("account.err.generic");
}

function block(title: string): { el: HTMLElement; body: HTMLElement; status: HTMLElement } {
  const body = h(
    "div",
    { class: "account-block-body" },
    h("p", { class: "muted" }, t("account.loading")),
  );
  const status = h("p", { class: "muted", role: "status" });
  return {
    el: h("section", { class: "account-block" }, h("h3", {}, title), body, status),
    body,
    status,
  };
}

const btn = (label: string, onclick: () => void, extra: Record<string, string> = {}) =>
  h("button", { class: "btn", type: "button", onclick, ...extra }, label);

async function run(
  status: HTMLElement,
  task: () => Promise<unknown>,
  done?: string,
): Promise<boolean> {
  status.textContent = "";
  try {
    await task();
    if (done) status.textContent = done;
    return true;
  } catch (e) {
    status.textContent = errText(e);
    return false;
  }
}

function methods(state: AccountState): HTMLElement {
  const b = block(t("account.methods"));
  const load = async () => {
    const [{ identities }, keys] = await Promise.all([
      listIdentities(),
      passkeysSupported() ? listPasskeys() : Promise.resolve({ passkeys: [] }),
    ]);
    clear(b.body);
    const linked = new Set(identities.map((i) => i.provider));
    for (const p of ["github", "google", "email"]) {
      if (linked.has(p)) {
        b.body.append(
          h(
            "div",
            { class: "account-row" },
            h("span", {}, t(`account.provider.${p}` as MessageKey)),
            btn(
              t("account.unlink"),
              () =>
                void run(b.status, () => unlinkIdentity(p)).then((ok) => {
                  if (ok) void load();
                }),
            ),
          ),
        );
      } else if (state.providers.includes(p) && state.signInOrigin) {
        const u = new URL(`/auth/${p}/start`, state.signInOrigin);
        u.searchParams.set("link", "1");
        u.searchParams.set("return", returnUrl(location.href));
        b.body.append(
          h(
            "div",
            { class: "account-row" },
            h("span", { class: "muted" }, t(`account.provider.${p}` as MessageKey)),
            h("a", { class: "btn", href: u.toString(), "data-link": p }, t("account.link")),
          ),
        );
      }
    }
    for (const k of keys.passkeys) {
      b.body.append(
        h(
          "div",
          { class: "account-row" },
          h("span", {}, `${t("account.passkey")}: ${k.name}`),
          h("span", { class: "muted" }, fmtDate(k.lastUsedAt)),
          btn(
            t("account.remove"),
            () =>
              void run(b.status, () => removePasskey(k.id)).then((ok) => {
                if (ok) void load();
              }),
          ),
        ),
      );
    }
    if (passkeysSupported()) {
      b.body.append(
        btn(
          t("account.addPasskey"),
          () =>
            void run(
              b.status,
              () => addPasskey(navigator.platform || "Passkey"),
              t("account.passkeyAdded"),
            ).then((ok) => {
              if (ok) void load();
            }),
          { "data-action": "add-passkey" },
        ),
      );
    }
  };
  void load().catch((e) => (b.body.textContent = errText(e)));
  return b.el;
}

function devices(): HTMLElement {
  const b = block(t("account.devices"));
  const load = async () => {
    const { sessions } = await listSessions();
    clear(b.body);
    for (const s of sessions) {
      b.body.append(
        h(
          "div",
          { class: "account-row" },
          h("span", {}, s.label || t("account.unknownDevice")),
          h("span", { class: "muted" }, s.current ? t("account.thisDevice") : fmtDate(s.createdAt)),
          s.current
            ? ""
            : btn(
                t("account.endSession"),
                () =>
                  void run(b.status, () => endSession(s.id)).then((ok) => {
                    if (ok) void load();
                  }),
              ),
        ),
      );
    }
  };
  void load().catch((e) => (b.body.textContent = errText(e)));
  return b.el;
}

function cloud(ws: Workspace | null): HTMLElement {
  const b = block(t("account.cloud"));
  const load = async () => {
    const { projects, usage } = await listProjects();
    clear(b.body);
    b.body.append(
      h(
        "p",
        { class: "muted" },
        t("account.cloud.usage", { used: fmtKb(usage.bytes), max: fmtKb(usage.maxBytes) }),
      ),
    );
    if (ws) {
      b.body.append(
        btn(
          t("account.cloud.save"),
          () =>
            void run(
              b.status,
              () => saveToCloud(ws, "Glot project"),
              t("account.cloud.saved"),
            ).then((ok) => {
              if (ok) void load();
            }),
          { "data-action": "cloud-save" },
        ),
      );
    }
    const mine = linkedCloudId();
    for (const p of projects) {
      b.body.append(
        h(
          "div",
          { class: "account-row" },
          h("span", {}, p.name + (p.id === mine ? ` (${t("account.cloud.thisOne")})` : "")),
          h("span", { class: "muted" }, `${fmtDate(p.updatedAt)} · ${fmtKb(p.bytes)}`),
          ws
            ? btn(
                t("account.cloud.open"),
                () => void run(b.status, () => openFromCloud(ws, p.id), t("account.cloud.opened")),
              )
            : "",
          btn(
            t("account.remove"),
            () =>
              void run(b.status, () => deleteFromCloud(p.id)).then((ok) => {
                if (ok) void load();
              }),
          ),
        ),
      );
    }
  };
  void load().catch((e) => (b.body.textContent = errText(e)));
  return b.el;
}

function tokens(): HTMLElement {
  const b = block(t("account.tokens"));
  const load = async () => {
    const { tokens: list } = await listTokens();
    clear(b.body);
    b.body.append(h("p", { class: "muted" }, t("account.tokens.about")));
    for (const k of list) {
      b.body.append(
        h(
          "div",
          { class: "account-row" },
          h("span", {}, k.name),
          h("span", { class: "muted" }, fmtDate(k.lastUsedAt)),
          btn(
            t("account.revoke"),
            () =>
              void run(b.status, () => revokeToken(k.id)).then((ok) => {
                if (ok) void load();
              }),
          ),
        ),
      );
    }
    const name = h("input", {
      type: "text",
      maxlength: 60,
      placeholder: t("account.tokens.name"),
      "aria-label": t("account.tokens.name"),
    });
    b.body.append(
      h(
        "div",
        { class: "account-row" },
        name,
        btn(
          t("account.tokens.create"),
          () =>
            void run(b.status, async () => {
              const made = await createToken(name.value || "API token");
              await load();
              b.body.append(
                h("p", {}, t("account.tokens.once")),
                h("code", { class: "account-token", "data-token": "" }, made.token),
              );
            }),
        ),
      ),
    );
  };
  void load().catch((e) => (b.body.textContent = errText(e)));
  return b.el;
}

function data(close: () => void, refresh: () => void): HTMLElement {
  const b = block(t("account.data"));
  clear(b.body);
  let armed = false;
  const del = btn(
    t("account.close"),
    () => {
      if (!armed) {
        armed = true;
        del.textContent = t("account.close.confirm");
        return;
      }
      void run(b.status, closeAccount).then((ok) => {
        if (ok) {
          close();
          refresh();
        }
      });
    },
    { "data-action": "close-account" },
  );
  b.body.append(
    h(
      "div",
      { class: "account-row" },
      btn(t("account.export"), () => void run(b.status, downloadExport)),
    ),
    h("p", { class: "muted" }, t("account.close.about")),
    del,
  );
  return b.el;
}

/** Opens the Account dialog for the signed-in person. */
export function openAccountPage(
  state: AccountState,
  ws: Workspace | null,
  refresh: () => void,
): void {
  const user = state.user!;
  const status = h("span", { class: "muted", role: "status" });
  const d = h("dialog", {
    class: "dialog account-dialog account-page",
    "aria-labelledby": "account-title",
  });
  const close = () => d.close();
  d.append(
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "account-title" }, userLabel(user)),
      user.email ? h("p", {}, user.email) : "",
      h(
        "p",
        {},
        t("account.plan", {
          tier: t(user.tier === "pro" ? "account.tier.pro" : "account.tier.free"),
        }),
      ),
      methods(state),
      devices(),
      cloud(ws),
      tokens(),
      data(close, refresh),
      h(
        "div",
        { class: "dialog-actions" },
        btn(
          t("account.signOut"),
          () =>
            void signOut().then((ok) =>
              ok ? (close(), refresh()) : (status.textContent = t("account.signOut.failed")),
            ),
          { "data-action": "sign-out" },
        ),
        status,
        h("button", { class: "btn", value: "close" }, t("common.close")),
      ),
    ),
  );
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
}
