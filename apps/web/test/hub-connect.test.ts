import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const keys = new Map<string, string>();
vi.mock("../src/ai/keystore", () => ({
  saveKey: async (k: string, v: string) => void keys.set(k, v),
  loadKey: async (k: string) => keys.get(k) ?? null,
  forgetKey: (k: string) => void keys.delete(k),
}));

import { directCall, directState, partnerFromTools, startDirect } from "../src/hub/direct";
import { accessToken, finishSignIn, startSignIn } from "../src/hub/oauth";
import { getPartner, setPartner } from "../src/partner";

function store(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A fake TradeGlot ID and hub: discovery, registration, token, MCP. */
function fakeServers(tools: string[], calls: { url: string; init?: RequestInit }[] = []) {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === "https://mcp.tradeglot.com/.well-known/oauth-protected-resource/mcp")
      return json({ authorization_servers: ["https://id.tradeglot.com"] });
    if (url === "https://id.tradeglot.com/.well-known/oauth-authorization-server")
      return json({
        authorization_endpoint: "https://id.tradeglot.com/oauth/authorize",
        token_endpoint: "https://id.tradeglot.com/oauth/token",
        registration_endpoint: "https://id.tradeglot.com/oauth/register",
      });
    if (url.endsWith("/oauth/register")) return json({ client_id: "c1" }, 201);
    if (url.endsWith("/oauth/token"))
      return json({ access_token: "at2", refresh_token: "rt2", expires_in: 3600 });
    if (url === "https://mcp.tradeglot.com/mcp") {
      const body = JSON.parse(String(init?.body)) as {
        id?: number;
        method: string;
        params?: { name?: string };
      };
      if (!body.id) return new Response(null, { status: 202 });
      if (body.method === "initialize") return json({ jsonrpc: "2.0", id: body.id, result: {} });
      if (body.method === "tools/list")
        return json({
          jsonrpc: "2.0",
          id: body.id,
          result: { tools: tools.map((name) => ({ name })) },
        });
      return json({
        jsonrpc: "2.0",
        id: body.id,
        result: { content: [{ type: "text", text: JSON.stringify({ tool: body.params?.name }) }] },
      });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
}

beforeEach(() => {
  keys.clear();
  setPartner(null);
  vi.stubGlobal("localStorage", store());
  vi.stubGlobal("sessionStorage", store());
  vi.stubGlobal("location", {
    origin: "http://localhost:5173",
    pathname: "/",
    search: "",
    href: "http://localhost:5173/",
  });
  vi.stubGlobal("history", { state: null, replaceState: () => {} });
});
afterEach(() => vi.unstubAllGlobals());

describe("partnerFromTools", () => {
  it("finds the partner from its get_signals tool and skips TradeGlot's own tools", () => {
    expect(partnerFromTools([{ name: "glot_compile_check" }, { name: "acme_get_signals" }])).toBe(
      "acme",
    );
    expect(
      partnerFromTools([{ name: "market_get_signals" }, { name: "glot_run_tests" }]),
    ).toBeNull();
    expect(partnerFromTools([])).toBeNull();
  });
});

describe("Connect TradeGlot", () => {
  it("registers a client and sends the browser to sign in with PKCE", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    let went = "";
    await startSignIn(fakeServers([], calls), (u) => (went = u));
    const u = new URL(went);
    expect(u.origin + u.pathname).toBe("https://id.tradeglot.com/oauth/authorize");
    expect(u.searchParams.get("client_id")).toBe("c1");
    expect(u.searchParams.get("redirect_uri")).toBe("http://localhost:5173/");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("scope")).toBe("market:read");
    const reg = calls.find((c) => c.url.endsWith("/oauth/register"));
    expect(JSON.parse(String(reg?.init?.body)).redirect_uris).toEqual(["http://localhost:5173/"]);
  });

  it("trades the returned code for tokens, and refuses a wrong state", async () => {
    let went = "";
    const f = fakeServers([]);
    await startSignIn(f, (u) => (went = u));
    const state = new URL(went).searchParams.get("state");
    location.search = `?code=abc&state=${state}`;
    location.href = `http://localhost:5173/?code=abc&state=${state}`;
    expect(await finishSignIn(f)).toBe("connected");
    expect(await accessToken(f)).toBe("at2");

    await startSignIn(f, () => {});
    location.search = "?code=abc&state=forged";
    expect(await finishSignIn(f)).toBe("failed");
  });

  it("sets a neutral partner from the hub and calls only its tools", async () => {
    keys.set("tradeglot-hub", JSON.stringify({ access: "at1", expires: Date.now() + 60_000 }));
    const f = fakeServers(["glot_compile_check", "acme_get_signals", "acme_list_symbols"]);
    expect(await startDirect(f)).toBe("connected");
    expect(getPartner()).toEqual({ id: "acme", name: "Signal partner" });
    const out = await directCall("acme_get_signals", { symbol: "XAUUSD" }, f);
    expect(out.content?.[0]?.text).toContain("acme_get_signals");
    await expect(directCall("glot_compile_check", {}, f)).rejects.toThrow();
  });

  it("says when no partner is linked, and stays off without a token", async () => {
    expect(await startDirect(fakeServers([]))).toBe("off");
    keys.set("tradeglot-hub", JSON.stringify({ access: "at1", expires: Date.now() + 60_000 }));
    expect(await startDirect(fakeServers(["glot_compile_check"]))).toBe("noPartner");
    expect(directState()).toBe("noPartner");
    expect(getPartner()).toBeNull();
  });
});
