// English strings for AI servers the user adds: AI on their computer (ui/ai-setup.ts) and MCP tools (ui/ai-mcp.ts); spread into `en`.
export const enAiServers = {
  "ai.local.url": "Server address",
  "ai.local.badUrl": "Enter an http or https address, for example http://localhost:11434/v1.",
  "ai.local.keyOptional": "API key (optional)",
  "ai.local.found": "Connected: {count} models on this server.",
  "ai.local.unreachable":
    "Cannot reach {url}. Check that the server is running and allows this site.",
  "ai.local.note":
    "Runs on your own computer or server: messages and the code the assistant reads go only to this address, never to TradeGlot. Works with any OpenAI-compatible server (Ollama, LM Studio, vLLM, llama.cpp). Ollama must allow this site: set OLLAMA_ORIGINS to {origin}. Pick a model that supports tool calls for edits and backtests.",
  "ai.mcp.title": "MCP tools",
  "ai.mcp.config": "MCP servers (mcpServers JSON)",
  "ai.mcp.note":
    "Add MCP servers the assistant may use, in the usual mcpServers shape with an http address and optional headers. The list is encrypted in this browser and requests go straight to each server, which must allow this site ({origin}). Tools that could place orders, move money, deploy or change accounts are never offered.",
  "ai.mcp.save": "Save and connect",
  "ai.mcp.connecting": "Connecting…",
  "ai.mcp.bad": "Could not read the list: {error}",
  "ai.mcp.count": "{count} tools",
  "ai.mcp.ok": "{name}: connected, {count} tools.",
  "ai.mcp.failed": "{name}: not connected ({error}).",
  "ai.mcp.refused": "Not offered: {tools}.",
};
