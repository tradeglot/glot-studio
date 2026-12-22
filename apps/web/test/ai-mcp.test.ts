import { describe, expect, it } from "vitest";
import { McpClient, readReply } from "../src/ai/mcp-client";
import { McpTools, parseConfig, refusal } from "../src/ai/mcp-tools";
import { ToolRunner } from "../src/ai/tools";
import type { Workspace } from "../src/workspace/workspace";

type Rpc = { id?: number; method: string; params?: Record<string, unknown> };

/** A fake Streamable HTTP server: answers JSON, or SSE when `sse` is set. */
function server(tools: object[], sse = false) {
  const seen: { rpc: Rpc; headers: Record<string, string> }[] = [];
  const fetcher = (async (_url: string, init: RequestInit) => {
    const rpc = JSON.parse(String(init.body)) as Rpc;
    seen.push({ rpc, headers: init.headers as Record<string, string> });
    if (rpc.id === undefined) return new Response(null, { status: 202 });
    let result: unknown = {};
    if (rpc.method === "initialize") result = { protocolVersion: "2025-06-18" };
    if (rpc.method === "tools/list") result = { tools };
    if (rpc.method === "tools/call")
      result = { content: [{ type: "text", text: `ran ${String(rpc.params?.name)}` }] };
    const body = JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result });
    return new Response(sse ? `event: message\ndata: ${body}\n\n` : body, {
      headers: {
        "content-type": sse ? "text/event-stream" : "application/json",
        "mcp-session-id": "s1",
      },
    });
  }) as unknown as typeof fetch;
  return { seen, fetcher };
}

const TOOLS = [
  { name: "search_docs", description: "Search", inputSchema: { type: "object", properties: {} } },
  { name: "place_order", description: "Place an order" },
  { name: "get_quote" },
  { name: "wipe", annotations: { destructiveHint: true } },
];

describe("MCP tools in the AI panel", () => {
  it("reads the mcpServers shape and refuses commands", () => {
    expect(parseConfig('{"mcpServers":{"a":{"url":"https://x/mcp"}}}')).toEqual({
      a: { url: "https://x/mcp", headers: {} },
    });
    expect(() => parseConfig('{"mcpServers":{"a":{"command":"npx"}}}')).toThrow(/command/);
    expect(() => parseConfig("{")).toThrow(/JSON/);
    expect(parseConfig("")).toEqual({});
  });

  it("refuses tools that could trade, move money or are destructive", () => {
    expect(refusal({ name: "place_order" })).not.toBeNull();
    expect(refusal({ name: "withdraw" })).not.toBeNull();
    expect(refusal({ name: "trade-propose" })).not.toBeNull();
    expect(refusal({ name: "wipe", annotations: { destructiveHint: true } })).not.toBeNull();
    expect(refusal({ name: "get_quote" })).toBeNull();
    expect(refusal({ name: "search_docs" })).toBeNull();
  });

  it("connects, lists allowed tools and calls them through the runner", async () => {
    const { seen, fetcher } = server(TOOLS, true);
    const mcp = new McpTools((c) => new McpClient(c.url, c.headers, fetcher));
    const [status] = await mcp.connect({
      docs: { url: "https://x/mcp", headers: { authorization: "Bearer t" } },
    });
    expect(status).toMatchObject({ ok: true, tools: ["search_docs", "get_quote"] });
    expect(status!.refused).toEqual(["place_order", "wipe"]);
    const ws = { files: new Map() } as unknown as Workspace;
    const runner = new ToolRunner({ ws, engine: null, propose: () => undefined, external: mcp });
    const names = runner.defs().map((d) => d.name);
    expect(names).toContain("mcp_docs_search_docs");
    expect(names.join(" ")).not.toMatch(/order|wipe/);
    expect(await runner.run("mcp_docs_get_quote", {})).toEqual({
      content: "ran get_quote",
      isError: false,
    });
    const call = seen.find((s) => s.rpc.method === "tools/call")!;
    expect(call.headers["mcp-session-id"]).toBe("s1");
    expect(call.headers.authorization).toBe("Bearer t");
    expect(seen.map((s) => s.rpc.method).slice(0, 2)).toEqual([
      "initialize",
      "notifications/initialized",
    ]);
  });

  it("reports a server it cannot reach", async () => {
    const failing = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    const mcp = new McpTools((c) => new McpClient(c.url, {}, failing));
    const [s] = await mcp.connect({ down: { url: "https://down/mcp" } });
    expect(s).toMatchObject({ ok: false, error: "Failed to fetch" });
    expect(mcp.defs()).toEqual([]);
  });

  it("finds the reply by id in a JSON answer", async () => {
    const res = new Response(JSON.stringify({ jsonrpc: "2.0", id: 3, result: { a: 1 } }), {
      headers: { "content-type": "application/json" },
    });
    expect(await readReply(res, 3)).toMatchObject({ result: { a: 1 } });
  });
});
