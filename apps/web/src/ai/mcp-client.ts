// A small MCP client for the AI panel over Streamable HTTP: initialize, list tools, call a tool.
// Requests go straight from the browser to the server the user added, so the server must allow
// this site (CORS). Answers may come as JSON or as a server-sent event stream.

export interface McpTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: { type?: string; properties?: Record<string, unknown>; required?: string[] };
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; title?: string };
}

export interface McpCallResult {
  content?: { type: string; text?: string; [k: string]: unknown }[];
  structuredContent?: unknown;
  isError?: boolean;
}

const PROTOCOL = "2025-06-18";

export class McpError extends Error {}

export class McpClient {
  private session: string | null = null;
  private protocol = PROTOCOL;
  private next = 1;

  constructor(
    readonly url: string,
    private readonly headers: Record<string, string> = {},
    private readonly fetcher: typeof fetch = (...a) => fetch(...a),
  ) {}

  async connect(signal?: AbortSignal): Promise<void> {
    const init = await this.request<{ protocolVersion?: string }>(
      "initialize",
      {
        protocolVersion: PROTOCOL,
        capabilities: {},
        clientInfo: { name: "glot-studio", version: "0.1" },
      },
      signal,
    );
    if (init.protocolVersion) this.protocol = init.protocolVersion;
    await this.post({ jsonrpc: "2.0", method: "notifications/initialized" }, signal);
  }

  async listTools(signal?: AbortSignal): Promise<McpTool[]> {
    const tools: McpTool[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 20; page++) {
      const r = await this.request<{ tools?: McpTool[]; nextCursor?: string }>(
        "tools/list",
        cursor ? { cursor } : {},
        signal,
      );
      tools.push(...(r.tools ?? []));
      cursor = r.nextCursor;
      if (!cursor) break;
    }
    return tools;
  }

  callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal) {
    return this.request<McpCallResult>("tools/call", { name, arguments: args }, signal);
  }

  private async request<T>(method: string, params: unknown, signal?: AbortSignal): Promise<T> {
    const id = this.next++;
    const res = await this.post({ jsonrpc: "2.0", id, method, params }, signal);
    const msg = await readReply(res, id);
    if (msg.error) throw new McpError(msg.error.message ?? `error ${msg.error.code ?? ""}`);
    return (msg.result ?? {}) as T;
  }

  private async post(body: unknown, signal?: AbortSignal): Promise<Response> {
    const headers: Record<string, string> = {
      ...this.headers,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": this.protocol,
    };
    if (this.session) headers["mcp-session-id"] = this.session;
    let res: Response;
    try {
      res = await this.fetcher(this.url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal,
      });
    } catch (e) {
      throw new McpError(e instanceof Error ? e.message : String(e));
    }
    if (!res.ok && res.status !== 202) throw new McpError(`HTTP ${res.status}`);
    const session = res.headers.get("mcp-session-id");
    if (session) this.session = session;
    return res;
  }
}

interface Reply {
  id?: number | string;
  result?: unknown;
  error?: { code?: number; message?: string };
}

/** The JSON-RPC reply with `id`, from a JSON body or a server-sent event stream. */
export async function readReply(res: Response, id: number): Promise<Reply> {
  const type = res.headers.get("content-type") ?? "";
  const text = await res.text();
  const candidates: unknown[] = [];
  if (type.includes("text/event-stream")) {
    for (const event of text.split(/\r?\n\r?\n/)) {
      const data = event
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart())
        .join("\n");
      if (data) candidates.push(parse(data));
    }
  } else candidates.push(parse(text));
  for (const c of candidates.flat()) {
    if (c && typeof c === "object" && (c as Reply).id === id) return c as Reply;
  }
  throw new McpError("no answer from the server");
}

function parse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
