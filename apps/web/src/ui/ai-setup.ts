// AI drawer header: provider (the free tier, or Anthropic, OpenAI, Gemini, DeepSeek with a key), its
// key and the model. Keys are kept per provider, encrypted in this browser; models come from the
// provider's own list. The free tier needs no key and has one model. AI on the user's own
// computer takes a server address, an optional key, and a model from that server's list.
import { loadFreeQuota, onFreeQuota, type FreeQuota, type FreeWindow } from "../ai/free";
import { forgetKey, loadKey, saveKey } from "../ai/keystore";
import { LOCAL_PRESETS, normalizeBase } from "../ai/local";
import type { AiProvider } from "../ai/provider";
import {
  PROVIDERS,
  loadChoice,
  localUrl,
  providerSpec,
  rankModels,
  saveChoice,
  type ProviderSpec,
} from "../ai/providers";
import { t } from "../i18n";
import { usageWindow, usedPct } from "./assistant/usage-window";
import { clear, h } from "./dom";

export class AiSetup {
  private choice = loadChoice();
  private stopQuota: () => void = () => undefined;
  /** A provider ready to answer (key and model set), or null when the key is missing. */
  onReady: (p: AiProvider | null) => void = () => undefined;

  constructor(private readonly el: HTMLElement) {}

  async render(): Promise<void> {
    this.stopQuota();
    clear(this.el);
    const spec = providerSpec(this.choice.provider);
    const select = h("select", { class: "ai-provider", "aria-label": t("ai.provider") });
    for (const p of PROVIDERS)
      select.append(h("option", { value: p.id, selected: p.id === spec.id }, p.label));
    select.addEventListener("change", () => {
      this.choice.provider = providerSpec(select.value).id;
      saveChoice(this.choice);
      void this.render();
    });
    this.el.append(select);
    if (spec.noKey) return this.free(spec);
    if (spec.local) return this.local(spec, (await loadKey(spec.id)) ?? "");
    const key = await loadKey(spec.id);
    if (key) this.withKey(spec, key);
    else this.askKey(spec);
  }

  private model(spec: ProviderSpec): string {
    return this.choice.models[spec.id] ?? spec.defaultModel;
  }

  private withKey(spec: ProviderSpec, key: string): void {
    const listId = `ai-models-${spec.id}`;
    const list = h("datalist", { id: listId });
    const model = h("input", {
      class: "ai-model",
      list: listId,
      value: this.model(spec),
      spellcheck: false,
      "aria-label": t("ai.model"),
      title: t("ai.model"),
    });
    const apply = () => {
      const m = model.value.trim() || spec.defaultModel;
      this.choice.models[spec.id] = m;
      saveChoice(this.choice);
      this.onReady(spec.create(key, m));
    };
    model.addEventListener("change", apply);
    const forget = h("button", { class: "btn btn-ghost btn-small" }, t("ai.key.forget"));
    forget.addEventListener("click", () => {
      forgetKey(spec.id);
      this.onReady(null);
      void this.render();
    });
    this.el.append(
      h(
        "label",
        { class: "ai-model-row" },
        h("span", { class: "muted" }, t("ai.model")),
        model,
        list,
      ),
      h("span", { class: "muted" }, t("ai.key.saved")),
      forget,
    );
    apply();
    spec
      .listModels(key)
      .then((ids) => {
        const ranked = rankModels(spec, ids);
        for (const id of ranked) list.append(h("option", { value: id }));
        // A remembered or default model the provider no longer lists: offer the best listed one.
        if (ranked.length && !ranked.includes(model.value) && !this.choice.models[spec.id]) {
          model.value = ranked[0]!;
          apply();
        }
      })
      .catch(() => undefined);
  }

  private local(spec: ProviderSpec, key: string): void {
    const presets = h("datalist", { id: "ai-local-presets" });
    for (const p of LOCAL_PRESETS) presets.append(h("option", { value: p.url }, p.label));
    const url = h("input", {
      class: "ai-local-url",
      list: "ai-local-presets",
      value: localUrl(),
      spellcheck: false,
      "aria-label": t("ai.local.url"),
      title: t("ai.local.url"),
    });
    const status = h("small", { class: "muted", role: "status", "data-ai-local": "" });
    url.addEventListener("change", () => {
      const base = normalizeBase(url.value);
      if (!base) {
        status.textContent = t("ai.local.badUrl");
        this.onReady(null);
        return;
      }
      this.choice.localUrl = base;
      saveChoice(this.choice);
      void this.render();
    });
    const secret = h("input", {
      type: "password",
      autocomplete: "off",
      class: "ai-local-key",
      placeholder: t("ai.local.keyOptional"),
      "aria-label": t("ai.local.keyOptional"),
    });
    secret.addEventListener("change", () => {
      const v = secret.value.trim();
      void (v ? saveKey(spec.id, v) : Promise.resolve(forgetKey(spec.id)))
        .catch(() => undefined)
        .then(() => this.render());
    });
    this.el.append(
      h(
        "label",
        { class: "ai-model-row" },
        h("span", { class: "muted" }, t("ai.local.url")),
        url,
        presets,
      ),
      key ? h("span", { class: "muted" }, t("ai.key.saved")) : secret,
    );
    this.withModel(spec, key, status);
    this.el.append(
      status,
      h("small", { class: "muted" }, t("ai.local.note", { origin: location.origin })),
    );
  }

  /** The model field for a local server, with the server's list and a reachability line. */
  private withModel(spec: ProviderSpec, key: string, status: HTMLElement): void {
    const list = h("datalist", { id: "ai-models-local" });
    const model = h("input", {
      class: "ai-model",
      list: "ai-models-local",
      value: this.model(spec),
      spellcheck: false,
      "aria-label": t("ai.model"),
      title: t("ai.model"),
    });
    const apply = () => {
      const m = model.value.trim() || spec.defaultModel;
      this.choice.models[spec.id] = m;
      saveChoice(this.choice);
      this.onReady(spec.create(key, m));
    };
    model.addEventListener("change", apply);
    this.el.append(
      h(
        "label",
        { class: "ai-model-row" },
        h("span", { class: "muted" }, t("ai.model")),
        model,
        list,
      ),
    );
    apply();
    spec
      .listModels(key)
      .then((ids) => {
        const ranked = rankModels(spec, ids);
        for (const id of ranked) list.append(h("option", { value: id }));
        status.textContent = t("ai.local.found", { count: String(ranked.length) });
        if (ranked.length && !ranked.includes(model.value)) {
          model.value = ranked[0]!;
          apply();
        }
      })
      .catch(() => {
        status.textContent = t("ai.local.unreachable", { url: localUrl() });
      });
  }

  private free(spec: ProviderSpec): void {
    const count = h("strong", { class: "ai-quota", role: "status", "data-ai-quota": "" });
    const windows = h("details", { class: "ai-usage", hidden: true });
    this.stopQuota = onFreeQuota((q) => {
      if (!count.isConnected) return this.stopQuota();
      const shown = Boolean(q.session && q.week);
      windows.hidden = !shown;
      if (shown) fillWindows(windows, q.session!, q.week!);
      // The windows say it all until one is used up; then the line says when it opens again.
      count.textContent = shown && q.left !== 0 ? "" : quotaText(q);
      count.dataset.aiQuota = String(q.left ?? "");
    });
    this.el.append(
      count,
      windows,
      h("small", { class: "muted", "data-ai-free": "true" }, t("ai.free.note")),
    );
    this.onReady(spec.create("", spec.defaultModel));
    void loadFreeQuota();
  }

  private askKey(spec: ProviderSpec): void {
    this.onReady(null);
    const field = h("input", {
      type: "password",
      autocomplete: "off",
      placeholder: spec.keyHint,
      "aria-label": t("ai.key.label", { provider: spec.label }),
    });
    const save = h("button", { class: "btn btn-small" }, t("ai.key.save"));
    const submit = async () => {
      const v = field.value.trim();
      if (!v) return;
      await saveKey(spec.id, v).catch(() => undefined);
      void this.render();
    };
    save.addEventListener("click", () => void submit());
    field.addEventListener("keydown", (e) => {
      if (e.key === "Enter") void submit();
    });
    const link = h(
      "a",
      { href: spec.keyUrl, target: "_blank", rel: "noopener noreferrer" },
      t("ai.key.get"),
    );
    this.el.append(
      h("div", { class: "ai-key" }, field, save),
      h("small", { class: "muted" }, t("ai.key.note", { provider: spec.label }), " ", link),
    );
  }
}

const asWindow = (w: FreeWindow) => ({
  ...w,
  resetsAt: w.resetsAt ? Date.parse(w.resetsAt) : undefined,
});

/** "Allowance: 5 hours 12% · week 4%"; opened, a bar for each window, as in the assistant's chat. */
function fillWindows(el: HTMLElement, session: FreeWindow, week: FreeWindow): void {
  const [s, w] = [asWindow(session), asWindow(week)];
  const share = (p: number | null) => (p === null ? "∞" : `${p}%`);
  clear(el);
  el.append(
    h("summary", {}, t("ai.free.windows", { s: share(usedPct(s)), w: share(usedPct(w)) })),
    usageWindow(t("assistant.usage.session"), s),
    usageWindow(t("assistant.usage.week"), w),
  );
}

/** "7 of 10 free requests left today, resets at 07:00" (or the share of tokens used), viewer's time. */
export function quotaText(q: FreeQuota): string {
  const d = q.resetsAt ? new Date(q.resetsAt) : null;
  const today = d?.toDateString() === new Date().toDateString();
  const at =
    d?.toLocaleString([], {
      hour: "2-digit",
      minute: "2-digit",
      ...(today || q.unit !== "tokens" ? {} : { weekday: "short" }),
    }) ?? "—";
  if (!q.siteOpen) return t("ai.free.siteUsed", { at });
  if (q.left === null || q.limit === null) return t("ai.free.noLimit");
  if (q.unit === "tokens") {
    if (q.left <= 0) return t("ai.free.tokensUsed", { at });
    const pct = Math.min(99, Math.round((1 - q.left / q.limit) * 100));
    return t("ai.free.tokens", { pct: String(pct) });
  }
  if (q.left <= 0) return t("ai.free.used", { limit: String(q.limit), at });
  return t("ai.free.left", { left: String(q.left), limit: String(q.limit), at });
}
