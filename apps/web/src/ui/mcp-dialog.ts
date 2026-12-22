// "Connect your AI tool": the public glot-mcp endpoint of this Studio (`/api/mcp`, served by the
// glot-studio-service Worker) with ready-to-paste set-ups for common MCP clients. Code tools only:
// the endpoint has no trading tools and keeps nothing.
import { t } from "../i18n";
import { h } from "./dom";

export const MCP_TOOLS = ["compile_check", "convert_code", "run_tests"] as const;
const NAME = "glot-studio";

/** Set-up snippets per client for the endpoint `url`. */
export function mcpSnippets(url: string): { id: string; label: string; code: string }[] {
  const json = (v: unknown) => JSON.stringify(v, null, 2);
  return [
    {
      id: "claude-code",
      label: "Claude Code",
      code: `claude mcp add --transport http ${NAME} ${url}`,
    },
    { id: "claude-desktop", label: "Claude (desktop, web)", code: url },
    {
      id: "cursor",
      label: "Cursor (.cursor/mcp.json)",
      code: json({ mcpServers: { [NAME]: { url } } }),
    },
    {
      id: "vscode",
      label: "VS Code (.vscode/mcp.json)",
      code: json({ servers: { [NAME]: { type: "http", url } } }),
    },
  ];
}

async function copy(text: string, status: HTMLElement): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = t("share.copied");
  } catch {
    status.textContent = t("share.copyManually");
  }
}

export function openMcpDialog(): HTMLDialogElement {
  const url = `${location.origin}/api/mcp`;
  const status = h("span", { class: "muted", role: "status" });
  const blocks = mcpSnippets(url).map((s) =>
    h(
      "div",
      { class: "mcp-snippet", "data-client": s.id },
      h(
        "div",
        { class: "mcp-snippet-head" },
        h("strong", {}, s.label),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-ghost btn-small",
            "aria-label": t("mcp.copyFor", { client: s.label }),
            onclick: () => void copy(s.code, status),
          },
          t("share.copy"),
        ),
      ),
      s.id === "claude-desktop" ? h("p", { class: "muted" }, t("mcp.claudeApp")) : "",
      h("pre", { class: "mcp-code", tabindex: "0" }, s.code),
    ),
  );
  const dialog = h(
    "dialog",
    { class: "dialog mcp", "aria-labelledby": "mcp-title" },
    h(
      "form",
      { method: "dialog" },
      h("h2", { id: "mcp-title" }, t("mcp.title")),
      h("p", {}, t("mcp.intro")),
      h(
        "label",
        { class: "field" },
        h("span", {}, t("mcp.url")),
        h("input", { name: "mcp-url", readonly: true, value: url, spellcheck: "false" }),
      ),
      h("p", { class: "muted" }, t("mcp.tools", { tools: MCP_TOOLS.join(", ") })),
      ...blocks,
      h("p", { class: "muted" }, t("mcp.privacy")),
      h(
        "div",
        { class: "dialog-actions" },
        status,
        h("button", { class: "btn btn-primary", value: "close" }, t("common.close")),
      ),
    ),
  );
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
