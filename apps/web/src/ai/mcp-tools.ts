// MCP servers the user adds to the AI panel, in the common `mcpServers` shape:
//   { "mcpServers": { "name": { "url": "https://…/mcp", "headers": { "Authorization": "Bearer …" } } } }
// The list (it may hold tokens) is encrypted in this browser like the AI keys. Their tools are
// offered to the model as `mcp_<server>_<tool>`. Tools that could trade, move money, deploy or
// change accounts are refused by name, and so is any tool the server marks destructive.
import { forgetKey, loadKey, saveKey } from "./keystore";
import { McpClient, type McpTool } from "./mcp-client";
import type { ToolDef, ToolOutcome } from "./tools";

export interface McpServerConfig {
  url: string;
  headers?: Record<string, string>;
}

export type McpConfig = Record<string, McpServerConfig>;

export interface McpServerStatus {
  name: string;
  ok: boolean;
  tools: string[];
  refused: string[];
  error?: string;
}

const STORE = "mcp-servers";
const PREFIX = "mcp_";

/** Words in a tool name that mean it could act on money, orders, accounts or deployments. */
const BLOCKED =
  /(^|[_\-.\s])(order|orders|trade|trading|buy|sell|deploy|withdraw|withdrawal|transfer|payout|payment|pay|send|wallet|broker|position|positions|cancel|close|sign|mandate|approve|confirm|delete|remove)($|[_\-.\s])/i;

/** Why a server tool is refused, or null when the AI panel may offer it. */
export function refusal(tool: McpTool): string | null {
  if (BLOCKED.test(tool.name) || BLOCKED.test(tool.title ?? tool.annotations?.title ?? ""))
    return "could act on orders, money or accounts";
  if (tool.annotations?.destructiveHint === true && tool.annotations.readOnlyHint !== true)
    return "marked destructive by its server";
  return null;
}

/** Reads the pasted configuration; throws with a plain message when it is not usable. */
export function parseConfig(text: string): McpConfig {
  if (!text.trim()) return {};
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("not valid JSON");
  }
  const servers =
    raw && typeof raw === "object" && "mcpServers" in raw
      ? (raw as { mcpServers: unknown }).mcpServers
      : raw;
  if (!servers || typeof servers !== "object" || Array.isArray(servers))
    throw new Error('expected { "mcpServers": { "name": { "url": "…" } } }');
  const out: McpConfig = {};
  for (const [name, v] of Object.entries(servers as Record<string, unknown>)) {
    const s = v as { url?: unknown; headers?: unknown; command?: unknown };
    if (typeof s?.url !== "string") {
      throw new Error(
        s?.command
          ? `${name}: a browser cannot start a command; give the server's http address`
          : `${name}: missing "url"`,
      );
    }
    if (!/^https?:\/\//i.test(s.url)) throw new Error(`${name}: the url must start with http`);
    const headers: Record<string, string> = {};
    if (s.headers && typeof s.headers === "object")
      for (const [k, hv] of Object.entries(s.headers)) if (typeof hv === "string") headers[k] = hv;
    out[name] = { url: s.url, headers };
  }
  return out;
}

export async function loadConfigText(): Promise<string> {
  return (await loadKey(STORE)) ?? "";
}

export async function saveConfigText(text: string): Promise<void> {
  if (text.trim()) await saveKey(STORE, text);
  else forgetKey(STORE);
}

function toolName(server: string, tool: string): string {
  return (PREFIX + server + "_" + tool).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
}

interface Entry {
  client: McpClient;
  tool: string;
  def: ToolDef;
}

type Factory = (cfg: McpServerConfig) => McpClient;

/** The connected servers and the tools the AI panel may call on them. */
export class McpTools {
  private entries = new Map<string, Entry>();
  status: McpServerStatus[] = [];

  constructor(private readonly make: Factory = (c) => new McpClient(c.url, c.headers)) {}

  async connect(config: McpConfig, signal?: AbortSignal): Promise<McpServerStatus[]> {
    const entries = new Map<string, Entry>();
    const status = await Promise.all(
      Object.entries(config).map(async ([name, cfg]): Promise<McpServerStatus> => {
        const client = this.make(cfg);
        try {
          await client.connect(signal);
          const tools: string[] = [];
          const refused: string[] = [];
          for (const tool of await client.listTools(signal)) {
            const id = toolName(name, tool.name);
            if (refusal(tool) || entries.has(id)) {
              refused.push(tool.name);
              continue;
            }
            tools.push(tool.name);
            entries.set(id, { client, tool: tool.name, def: toDef(id, name, tool) });
          }
          return { name, ok: true, tools, refused };
        } catch (e) {
          const error = e instanceof Error ? e.message : String(e);
          return { name, ok: false, tools: [], refused: [], error };
        }
      }),
    );
    this.entries = entries;
    this.status = status;
    return status;
  }

  defs(): ToolDef[] {
    return [...this.entries.values()].map((e) => e.def);
  }

  has(name: string): boolean {
    return this.entries.has(name);
  }

  async call(name: string, args: Record<string, unknown>): Promise<ToolOutcome> {
    const e = this.entries.get(name);
    if (!e) return { content: `unknown tool ${name}`, isError: true };
    try {
      const r = await e.client.callTool(e.tool, args);
      const text = (r.content ?? [])
        .map((c) => (c.type === "text" ? (c.text ?? "") : `[${c.type}]`))
        .join("\n");
      const content = text || JSON.stringify(r.structuredContent ?? {});
      return { content: content.slice(0, 50_000), isError: r.isError === true };
    } catch (err) {
      return { content: err instanceof Error ? err.message : String(err), isError: true };
    }
  }
}

function toDef(id: string, server: string, tool: McpTool): ToolDef {
  const schema = tool.inputSchema ?? {};
  return {
    name: id,
    description: `[MCP server "${server}"] ${tool.description ?? tool.title ?? tool.name}`.slice(
      0,
      1000,
    ),
    input_schema: {
      ...(schema as object),
      type: "object",
      properties: schema.properties ?? {},
      ...(schema.required ? { required: schema.required } : {}),
    },
  };
}

/** The app's one set of user MCP servers, shared by the AI panel and its settings. */
export const mcpTools = new McpTools();
