// Opens the unpacked extension in Chromium with scripted sites and prices. The side panel opens
// as a page pinned to a tab (`panel.html?tab=<id>`), since tests cannot reach Chrome's own panel.
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  test as base,
  chromium,
  type BrowserContext,
  type Page,
  type Route,
  type Worker,
} from "@playwright/test";

const MINUTE = 60_000;
const FRAMES: Record<string, number> = {
  "1m": 1,
  "5m": 5,
  "15m": 15,
  "1h": 60,
  "4h": 240,
  "1d": 1440,
};

export interface Lens {
  context: BrowserContext;
  worker: Worker;
  /** Prices served from now on: the last close, and the last minute's high. */
  prices: { close: number; high: number };
  /** The hub's signals from now on, and whether it still accepts the sign-in. */
  hub: Hub;
  /** Opens a page of a trading site and Lens beside it. */
  beside: (url: string, title: string) => Promise<{ site: Page; panel: Page }>;
}

export interface Hub {
  signals: object[];
  signedIn: boolean;
  /** Tools called, with the token that came along. */
  calls: { tool: string; token: string | null }[];
}

export interface Options {
  locale: string;
  scheme: "dark" | "light";
  scale: number;
}

export const test = base.extend<{ lens: Lens; options: Options }>({
  options: [{ locale: "en-US", scheme: "dark", scale: 1 }, { option: true }],
  lens: async ({ options }, use) => {
    const dir = await mkdtemp(join(tmpdir(), "lens-"));
    await cp(
      fileURLToPath(new URL(`../${process.env.LENS_DIST ?? "dist/mock"}`, import.meta.url)),
      dir,
      {
        recursive: true,
      },
    );
    await allowSites(dir);
    const context = await chromium.launchPersistentContext("", {
      channel: process.env.PW_CHROMIUM ? undefined : "chromium",
      executablePath: process.env.PW_CHROMIUM,
      locale: options.locale,
      colorScheme: options.scheme,
      deviceScaleFactor: options.scale,
      viewport: { width: 400, height: 900 },
      args: [
        `--disable-extensions-except=${dir}`,
        `--load-extension=${dir}`,
        `--lang=${options.locale}`,
      ],
    });
    const prices = { close: 100, high: 100 };
    await script(context, prices);
    const hub: Hub = { signals: [], signedIn: true, calls: [] };
    await partner(context, hub);
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const id = new URL(worker.url()).host;
    await use({
      context,
      worker,
      prices,
      hub,
      beside: async (url, title) => {
        const site = await context.newPage();
        titles.set(url, title);
        await site.goto(url);
        const tab = await worker.evaluate(
          async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)!.id,
          site.url(),
        );
        const panel = await context.newPage();
        await panel.goto(`chrome-extension://${id}/panel.html?tab=${tab}`);
        return { site, panel };
      },
    });
    await context.close();
    await rm(dir, { recursive: true, force: true });
  },
});
export { expect } from "@playwright/test";

const titles = new Map<string, string>();

/** The person's "Always allow", which only a click in Chrome's own dialog can give. */
async function allowSites(dir: string): Promise<void> {
  const file = join(dir, "manifest.json");
  const manifest = JSON.parse(await readFile(file, "utf8"));
  manifest.host_permissions.push(...manifest.optional_host_permissions);
  delete manifest.optional_host_permissions;
  await writeFile(file, JSON.stringify(manifest));
}

async function script(context: BrowserContext, prices: Lens["prices"]): Promise<void> {
  const sites = /^https:\/\/([\w-]+\.)*(tradingview|binance|bybit|okx)\.com\//;
  await context.route(sites, (r) => {
    const title = titles.get(r.request().url()) ?? "Page";
    return r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><title>${title}</title><p>Test page</p>`,
    });
  });
  await context.route("https://data-api.binance.vision/**", (r) => binance(r, prices));
  await context.route("https://studio-preview.tradeglot.com/api/feed/**", (r) =>
    r.fulfill({ json: { symbols: [] } }),
  );
  await context.routeWebSocket(/binance\.vision|tradeglot\.com/, (ws) => {
    const step = FRAMES[/@kline_(\w+)$/.exec(ws.url())?.[1] ?? ""];
    if (!step) return;
    const timer = setInterval(() => {
      const [t, o, h, l, c, v] = klines(step * MINUTE, 1, prices)[0]!;
      ws.send(JSON.stringify({ e: "kline", k: { t, o, h, l, c, v, x: false } }));
    }, 400);
    ws.onClose(() => clearInterval(timer));
  });
}

/** TradeGlot's sign-in server and hub, with a made-up partner. The sign-in window itself is Chrome's:
 * tests answer `launchWebAuthFlow` instead (panel-signals.spec.ts). */
async function partner(context: BrowserContext, hub: Hub): Promise<void> {
  await context.route("https://studio-preview.tradeglot.com/api/config", (r) =>
    r.fulfill({ json: { partner: { id: "acme", name: "Acme Signals" } } }),
  );
  await context.route("https://id.tradeglot.com/oauth/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path.endsWith("/register"))
      return r.fulfill({ status: 201, json: { client_id: "tgc_test" } });
    if (path.endsWith("/revoke")) return r.fulfill({ json: {} });
    if (!hub.signedIn) return r.fulfill({ status: 400, json: { error: "invalid_grant" } });
    return r.fulfill({ json: { access_token: "tgo_1", refresh_token: "tgr_1", expires_in: 3600 } });
  });
  await context.route("https://mcp.tradeglot.com/mcp", (r) => {
    const { params } = r.request().postDataJSON() as { params: { name: string } };
    hub.calls.push({ tool: params.name, token: r.request().headers().authorization ?? null });
    if (!hub.signedIn) return r.fulfill({ status: 401, json: { error: "sign_in_required" } });
    const answers: Record<string, object> = {
      acme_list_symbols: { symbols: [{ symbol: "XAUUSD" }, { symbol: "SOLUSDT" }] },
      acme_list_strategies: { strategies: [{ id: "A", tfs: ["M5", "M15"] }] },
      acme_get_signals: { time_basis: "broker_server", delay_min: 0, signals: hub.signals },
    };
    const text = JSON.stringify(answers[params.name]);
    return r.fulfill({
      json: { jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text }] } },
    });
  });
}

function binance(route: Route, prices: Lens["prices"]): Promise<void> {
  const url = new URL(route.request().url());
  const symbol = url.searchParams.get("symbol") ?? "";
  if (symbol.startsWith("NOPE"))
    return route.fulfill({ status: 400, json: { code: -1121, msg: "Invalid symbol." } });
  if (url.pathname.endsWith("/klines")) {
    const step = FRAMES[url.searchParams.get("interval") ?? "1m"]! * MINUTE;
    const count = Number(url.searchParams.get("limit") ?? 500);
    return route.fulfill({ json: klines(step, count, prices) });
  }
  if (url.pathname.endsWith("/exchangeInfo"))
    return route.fulfill({
      json: {
        symbols: [
          {
            symbol,
            status: "TRADING",
            filters: [{ filterType: "PRICE_FILTER", tickSize: "0.01" }],
          },
        ],
      },
    });
  return route.fulfill({ json: {} });
}

/** A calm wave that ends at the scripted close. */
function klines(step: number, count: number, prices: Lens["prices"]): unknown[][] {
  const last = Math.floor(Date.now() / step) * step;
  const at = (back: number) => prices.close + Math.sin(back / 9) * 3 + Math.sin(back / 31) * 5;
  return Array.from({ length: count }, (_, i) => {
    const back = count - 1 - i;
    const time = last - back * step;
    const [open, close] = [at(back + 1), at(back)];
    const high = Math.max(open, close, back === 0 ? prices.high : 0) + (back === 0 ? 0 : 0.4);
    const s = (x: number) => x.toFixed(2);
    return [
      time,
      s(open),
      s(high),
      s(Math.min(open, close) - 0.4),
      s(close),
      "12",
      time + step - 1,
    ];
  });
}
