// "MCP tools" in the AI drawer: the user pastes MCP servers in the common `mcpServers` shape and
// the assistant may call their read-only tools. The list is encrypted in this browser; requests
// go straight from the browser to each server. Tools that could trade or move money are refused.
import {
  loadConfigText,
  mcpTools,
  parseConfig,
  saveConfigText,
  type McpServerStatus,
  type McpTools,
} from "../ai/mcp-tools";
import { t } from "../i18n";
import { clear, h } from "./dom";

const EXAMPLE = `{
  "mcpServers": {
    "docs": { "url": "https://example.com/mcp" }
  }
}`;

export function mountAiMcp(tools: McpTools = mcpTools): HTMLElement {
  const box = h("details", { class: "ai-mcp", "data-ai-mcp": "" });
  const summary = h("summary", {}, t("ai.mcp.title"));
  const text = h("textarea", {
    class: "ai-mcp-config",
    rows: 6,
    spellcheck: false,
    placeholder: EXAMPLE,
    "aria-label": t("ai.mcp.config"),
  });
  const save = h(
    "button",
    { class: "btn btn-small", "data-action": "ai-mcp-save" },
    t("ai.mcp.save"),
  );
  const status = h("div", { class: "ai-mcp-status", role: "status" });
  box.append(
    summary,
    h("small", { class: "muted" }, t("ai.mcp.note", { origin: location.origin })),
    text,
    h("div", { class: "ai-mcp-actions" }, save),
    status,
  );

  const connect = async (value: string, store: boolean) => {
    let config;
    try {
      config = parseConfig(value);
    } catch (e) {
      status.textContent = t("ai.mcp.bad", { error: e instanceof Error ? e.message : String(e) });
      return;
    }
    if (store) await saveConfigText(value).catch(() => undefined);
    if (Object.keys(config).length === 0) {
      await tools.connect({});
      clear(status);
      summary.textContent = t("ai.mcp.title");
      return;
    }
    status.textContent = t("ai.mcp.connecting");
    show(status, await tools.connect(config));
    const count = tools.defs().length;
    summary.textContent = `${t("ai.mcp.title")} · ${t("ai.mcp.count", { count: String(count) })}`;
  };
  save.addEventListener("click", () => void connect(text.value, true));
  void loadConfigText().then((v) => {
    text.value = v;
    if (v.trim()) void connect(v, false);
  });
  return box;
}

function show(el: HTMLElement, list: McpServerStatus[]): void {
  clear(el);
  for (const s of list) {
    const line = s.ok
      ? t("ai.mcp.ok", { name: s.name, count: String(s.tools.length) })
      : t("ai.mcp.failed", { name: s.name, error: s.error ?? "" });
    const row = h("p", { class: s.ok ? "muted" : "ai-mcp-error", "data-server": s.name }, line);
    if (s.refused.length)
      row.append(" ", t("ai.mcp.refused", { tools: s.refused.slice(0, 8).join(", ") }));
    el.append(row);
  }
}
