// A self-hosted Studio (no `/api/config` partner, no account bridge) connects to TradeGlot from
// Settings: OAuth with PKCE and a client registered on the fly, then the signal partner's scores
// come straight from the MCP hub. TradeGlot ID and the hub are mocked with page.route; the partner
// id is found from the hub's tool list and shown under the neutral name. Numbers are made up.
import { expect, test, type Page, type Route } from "@playwright/test";
import { MARKET, home } from "./paper-helpers";
import { menuAction } from "./studio-helpers";

const ID = "https://id.tradeglot.com";
const HUB = "https://mcp.tradeglot.com";
const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, json: body });
const text = (body: unknown) => ({ content: [{ type: "text", text: JSON.stringify(body) }] });

async function servers(page: Page, seen: { auth: string[]; tools: string[] }) {
  await page.route("**/api/config", (r) => json(r, {}));
  await page.route("**/api/account/**", (r) => json(r, {}, 404));
  await page.route("**/api/me", (r) => json(r, {}, 404));
  await page.route(`${HUB}/.well-known/oauth-protected-resource/mcp`, (r) =>
    json(r, { authorization_servers: [ID] }),
  );
  await page.route(`${ID}/.well-known/oauth-authorization-server`, (r) =>
    json(r, {
      authorization_endpoint: `${ID}/oauth/authorize`,
      token_endpoint: `${ID}/oauth/token`,
      registration_endpoint: `${ID}/oauth/register`,
    }),
  );
  await page.route(`${ID}/oauth/register`, (r) => json(r, { client_id: "c1" }, 201));
  await page.route(`${ID}/oauth/authorize?*`, (r) => {
    const u = new URL(r.request().url());
    const back = new URL(u.searchParams.get("redirect_uri")!);
    back.searchParams.set("code", "code1");
    back.searchParams.set("state", u.searchParams.get("state")!);
    return r.fulfill({ status: 302, headers: { location: back.toString() } });
  });
  await page.route(`${ID}/oauth/token`, (r) => {
    seen.auth.push(r.request().postData() ?? "");
    return json(r, { access_token: "at1", refresh_token: "rt1", expires_in: 3600 });
  });
  await page.route(`${HUB}/mcp`, (r) => {
    expect(r.request().headers().authorization).toBe("Bearer at1");
    const body = r.request().postDataJSON() as {
      id?: number;
      method: string;
      params?: { name?: string; arguments?: { symbol?: string } };
    };
    if (!body.id) return r.fulfill({ status: 202, body: "" });
    const reply = (result: unknown) => json(r, { jsonrpc: "2.0", id: body.id, result });
    if (body.method === "initialize") return reply({ protocolVersion: "2025-06-18" });
    if (body.method === "tools/list")
      return reply({
        tools: ["glot_compile_check", "acme_list_symbols", "acme_get_signals"].map((name) => ({
          name,
        })),
      });
    const tool = body.params?.name ?? "";
    seen.tools.push(tool);
    if (tool === "acme_list_symbols") return reply(text({ symbols: [{ symbol: "BTCUSDT" }] }));
    return reply(
      text({
        signals:
          body.params?.arguments?.symbol === "BTCUSDT"
            ? [
                {
                  time: 1000,
                  symbol: "BTCUSDT",
                  tf: "M15",
                  direction: "BUY",
                  price: 100,
                  score: 61,
                },
              ]
            : [],
      }),
    );
  });
}

test("self-hosted: Connect TradeGlot in Settings, then signal partner scores from the hub", async ({
  page,
}) => {
  const seen = { auth: [] as string[], tools: [] as string[] };
  await servers(page, seen);
  await page.addInitScript((m) => {
    localStorage.setItem("glot-studio.role", "trader");
    localStorage.setItem("glot-studio.watchlist", JSON.stringify([m]));
  }, MARKET);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(home);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".watch-score-status")).toContainText("Connect your TradeGlot account");

  await menuAction(page, "settings");
  const block = page.locator("fieldset[data-section=hub]");
  await expect(block).toContainText("Not connected.");
  await block.locator("[data-action=hub-connect]").click();

  await expect.poll(() => seen.auth.length, { timeout: 20_000 }).toBe(1);
  expect(seen.auth[0]).toContain("code_verifier=");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  expect(page.url()).not.toContain("code=");
  expect(page.url()).toContain("engine=");
  const score = page.locator(`.watch-row[data-value="${MARKET}"] .watch-score`);
  await expect(score).toHaveText("61", { timeout: 15_000 });
  await expect(page.locator(".watch-score-status")).toContainText("Signal partner");
  expect(seen.tools).toContain("acme_get_signals");
  expect(seen.tools.every((t) => t.startsWith("acme_"))).toBe(true);

  await menuAction(page, "settings");
  await expect(page.locator("fieldset[data-section=hub]")).toContainText("Connected.");
});
