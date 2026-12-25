// Assistant section (C11, C14): typed commands become draft cards that only a hold sends, unknown
// words are asked once and saved, close all needs a 1 s hold, the dictionary lists every layer.
// Mocked feed (`?feed=mock`) and mocked account routes; no live host is reached.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openRows } from "./paper-helpers";

const home = `?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock`;
const ADA = {
  id: "u1",
  email: "ada@example.com",
  displayName: "Ada",
  avatarUrl: null,
  tier: "free",
};

interface Calls {
  hub: number;
  puts: { url: string; body: unknown }[];
}

async function open(page: Page, user: unknown, hub?: (text: string) => unknown): Promise<Calls> {
  const calls: Calls = { hub: 0, puts: [] };
  await page.addInitScript(() => {
    localStorage.setItem("glot-studio.role", "trader");
    // the daily morning report has its own test; keep it out of the others
    if (!sessionStorage.getItem("e2e.morning"))
      localStorage.setItem("glot.trader.morning", new Date().toDateString());
  });
  await page.route("**/api/me", (r) =>
    r.fulfill({
      json: { user, providers: user ? ["github"] : [], signInOrigin: "https://id.example.test" },
    }),
  );
  await page.route("**/api/account/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.route("**/api/account/lexicon", (r) => r.fulfill({ json: { words: [], max: 500 } }));
  await page.route("**/api/account/lexicon/*", (r) => {
    calls.puts.push({ url: r.request().url(), body: r.request().postDataJSON() });
    return r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/account/hub/assistant_parse", (r) => {
    calls.hub++;
    const args = (r.request().postDataJSON() as { arguments: { text: string } }).arguments;
    const body = hub?.(args.text);
    return body
      ? r.fulfill({ json: body })
      : r.fulfill({ status: 503, json: { error: "hub_off" } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${home}#trade/assistant`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator(".chat-panel")).toBeVisible();
  return calls;
}

const say = async (page: Page, text: string) => {
  await page.locator(".chat-input").fill(text);
  await page.locator(".chat-input").press("Enter");
};
const lastCard = (page: Page) => page.locator(".draft-card").last();

/** Presses the last card's hold button for `ms`, then lets go. */
async function holdLast(page: Page, button: string, ms: number): Promise<void> {
  const box = await lastCard(page).locator(button).boundingBox();
  if (!box) throw new Error(`${button} is not visible`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

test("a typed order drafts a paper card; only a hold sends it; signed out reads locally", async ({
  page,
}) => {
  const calls = await open(page, null);
  await expect(page.locator(".chat-note")).toHaveText(
    "Understanding: TradeGlot reader, on-device fallback",
  );
  await say(page, "buy 0.01 btc sl 90 tp 110");
  await expect(page.locator(".chat-msg[data-who=me]").last()).toHaveText(
    "› buy 0.01 btc sl 90 tp 110",
  );
  await expect(page.locator(".chat-msg[data-who=assistant]").last()).toContainText(
    "Drafted a paper ticket under your money rules",
  );
  const card = lastCard(page);
  await expect(card.locator(".draft-card-title")).toHaveText("Draft · Buy 0.01 BTCUSDT");
  await expect(card.locator(".paper-badge")).toHaveText("Paper");
  await expect(card.locator(".draft-card-line")).toContainText("Stop 90.00 · Target 110.00", {
    timeout: 15_000,
  });
  await expect(card.locator(".draft-card-line")).toContainText("passes the risk gate");
  // A click alone sends nothing.
  await card.locator(".draft-send").click();
  await expect(card.locator(".draft-card-done")).toBeHidden();
  await holdLast(page, ".draft-send", 700);
  await expect(card.locator(".draft-card-done")).toHaveText("Sent to the paper account.");
  expect(calls.hub).toBe(0);

  await page.locator(".trader-rail-item[data-section=market]").click();
  await expect(openRows(page)).toHaveCount(1);
  // The chat survives a reload.
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".trader-rail-item[data-section=assistant]").click();
  await expect(page.locator(".chat-msg[data-who=me]").first()).toHaveText(
    "› buy 0.01 btc sl 90 tp 110",
  );
});

test("charts and the price now show inside the chat, 1 minute included", async ({ page }) => {
  await open(page, null);
  await say(page, "biểu đồ bít 1 phút");
  const chart = page.locator(".chat-chart-card").last();
  await expect(chart.locator(".chat-chart-sym")).toHaveText("BTCUSDT");
  await expect(chart.locator(".chat-tf[aria-pressed=true]")).toHaveText("M1");
  await expect(chart.locator(".chat-mini-chart canvas")).toBeVisible();
  await chart.locator(".chat-tf", { hasText: "H1" }).click();
  await expect(chart.locator(".chat-tf[aria-pressed=true]")).toHaveText("H1");

  // No symbol named: the one the conversation is about.
  await say(page, "giá hiện tại");
  await expect(page.locator(".chat-msg[data-who=assistant] .chat-text").last()).toContainText(
    "BTCUSDT:",
    { timeout: 15_000 },
  );
  await expect(page.locator(".chat-chart-card")).toHaveCount(2);
});

test("signed in, a question goes to chat mode: text, chart and a draft card in the chat", async ({
  page,
}) => {
  await open(page, ADA);
  const sent: { messages: { role: string; content: string }[]; conversation_id?: string }[] = [];
  await page.route(/\/api\/account\/hub\/assistant_chat/, (r) => {
    sent.push((r.request().postDataJSON() as { arguments: (typeof sent)[number] }).arguments);
    const body = {
      text: "Bitcoin is in an uptrend on H1; support near 95.",
      cards: [
        { kind: "chart", symbol: "BTCUSDT", timeframe: "H1" },
        {
          kind: "order",
          symbol: "BTCUSDT",
          side: "BUY",
          type: "market",
          sl: 90,
          tp: 110,
          risk_pct: 0.5,
          reason: "Buy above support.",
        },
      ],
      usage: { used: 4200, limit: 60000, left: 55800 },
      memory: "Bitcoin is in an uptrend on H1; support near 95. More detail.",
    };
    body.cards.unshift({
      kind: "report",
      title: "Market analysis BTCUSDT · H1",
      subtitle: "2026-12-19 15:00 UTC",
      blocks: [
        { type: "stats", items: [{ label: "Trend", value: "Up", tone: "up" }] },
        {
          type: "table",
          title: "Levels",
          columns: ["Level", "Kind"],
          rows: [["95.00", "Support"]],
        },
        { type: "text", title: "Analysis", text: "- Above **SMA20**" },
        {
          type: "chart",
          symbol: "BTCUSDT",
          timeframe: "H1",
          levels: [
            { price: 95, label: "Support 95.00", kind: "support" },
            { price: 104, label: "Pivot", kind: "pivot" },
          ],
          candles: Array.from({ length: 12 }, (_, i) => [i, 96 + i, 98 + i, 95 + i, 97 + i]),
          lines: [{ name: "SMA20", values: Array.from({ length: 30 }, () => 99) }],
        },
        {
          type: "links",
          title: "Latest news",
          items: [
            {
              title: "Bitcoin ETF inflows hit record",
              url: "https://news.example.com/a",
              source: "coindesk.com",
              time: Date.now(),
              trusted: true,
              impact: [{ id: "etf_flows", effect: "up" }],
            },
          ],
        },
      ],
    } as never);
    return r.fulfill({
      json: { content: [{ type: "text", text: JSON.stringify(body) }], structuredContent: body },
    });
  });
  await say(page, "analyze bitcoin, should I buy?");
  const answer = page.locator(".chat-msg[data-who=assistant]").last();
  await expect(page.locator(".chat-text", { hasText: "uptrend on H1" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator(".chat-chart-card .chat-tf[aria-pressed=true]").last()).toHaveText(
    "H1",
  );
  await expect(answer.locator(".draft-card-title")).toContainText("BTCUSDT");
  const report = page.locator(".areport-card").last();
  await expect(report).toContainText("Market analysis BTCUSDT · H1");
  const chart = report.locator(".tchart");
  await expect(chart.locator(".tchart-up")).toHaveCount(12);
  await expect(chart.locator("g.tchart-sup")).toHaveCount(1);
  await expect(chart.locator("g.tchart-other")).toHaveCount(1); // not drawn as resistance
  await expect(chart.locator("g.tchart-res")).toHaveCount(0);
  const points = await chart.locator("polyline").getAttribute("points");
  expect(points?.split(" ")).toHaveLength(12); // the line is cut to the candles
  await expect(report.locator(".areport-table")).toBeHidden();
  await report.locator(".areport-toggle").click();
  await expect(report.locator(".areport-table")).toContainText("95.00");
  await expect(report.locator(".areport-text strong")).toHaveText("SMA20");
  await expect(report.locator(".areport-tag")).toHaveText([
    "Trusted source",
    "↑ May push the price up",
  ]);
  const usage = page.locator(".usage-btn");
  await expect(usage).toHaveText("7%");
  await usage.click();
  await expect(page.locator(".usage-panel")).toContainText("4,200 / 60,000 tokens");
  await expect(page.locator(".usage-panel")).toContainText("5-hour session");
  expect(sent[0]!.messages.at(-1)).toEqual({
    role: "user",
    content: "analyze bitcoin, should I buy?",
  });
  expect(sent[0]!.conversation_id).toMatch(/^c[a-z0-9]+$/);
});

test("attachments go with a chat message; a new conversation gets a new id", async ({ page }) => {
  await open(page, ADA);
  const sent: Record<string, unknown>[] = [];
  await page.route(/\/api\/account\/hub\/assistant_chat/, (r) => {
    sent.push((r.request().postDataJSON() as { arguments: Record<string, unknown> }).arguments);
    const body = {
      text: "The page says CPI rose 3.1%.",
      cards: [],
      usage: {
        used: 900,
        limit: 40000,
        left: 39100,
        binding: "session",
        session: { used: 900, limit: 40000, left: 39100, resetsAt: Date.now() + 3_600_000 },
        week: { used: 900, limit: 250000, left: 249100, resetsAt: Date.now() + 86_400_000 },
        conversation: { id: "x", used: 900, calls: 1 },
      },
    };
    // The live answer: NDJSON progress lines from the hub, then the result.
    const result = {
      content: [{ type: "text", text: JSON.stringify(body) }],
      structuredContent: body,
    };
    const lines = [
      { event: { stage: "reading", tools: ["get_news"] } },
      { event: { stage: "writing", text: "The page says" } },
      { done: { ok: true, result } },
    ];
    expect(r.request().url()).toContain("stream=1");
    return r.fulfill({
      contentType: "application/x-ndjson",
      body: lines.map((l) => JSON.stringify(l)).join("\n") + "\n",
    });
  });
  await page.locator(".chat-plus").click();
  await page.locator(".chat-menu-url").fill("https://example.com/cpi");
  await page.locator(".chat-menu-link .btn").click();
  await page.locator(".chat-plus").click();
  const chooser = page.waitForEvent("filechooser");
  await page.locator(".chat-menu-item", { hasText: "Document" }).click();
  await (
    await chooser
  ).setFiles({ name: "plan.md", mimeType: "text/markdown", buffer: Buffer.from("Entry 4100") });
  await expect(page.locator(".attach-chip")).toHaveCount(2);
  await page.locator(".chat-input").fill("summarize");
  await page.locator(".chat-send").click();
  await expect(page.locator(".chat-text", { hasText: "CPI rose 3.1%" })).toBeVisible();
  await expect(page.locator(".attach-chip")).toHaveCount(0);
  expect(sent[0]!.attachments).toEqual([
    { kind: "link", url: "https://example.com/cpi" },
    { kind: "text", name: "plan.md", text: "Entry 4100" },
  ]);
  const first = sent[0]!.conversation_id;
  await page.locator(".usage-btn").click();
  await expect(page.locator(".usage-panel")).toContainText("This week (7 days)");
  await page.locator(".usage-new").click();
  await page.locator(".chat-input").fill("why does inflation matter for markets?");
  await page.locator(".chat-send").click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]!.conversation_id).not.toBe(first);
  expect((sent[1]!.messages as unknown[]).length).toBe(1);
});

test("a background watch starts on the server only after a 1 second hold", async ({ page }) => {
  await open(page, ADA);
  const posted: Record<string, unknown>[] = [];
  await page.route("**/api/account/paper/sessions", (r) => {
    if (r.request().method() !== "POST")
      return r.fulfill({ json: { sessions: [], maxRunning: 5 } });
    posted.push(r.request().postDataJSON() as Record<string, unknown>);
    return r.fulfill({ status: 201, json: { session: { id: "s1" } } });
  });
  await say(page, "canh bít khung 15 phút, có điểm vào thì báo");
  const card = lastCard(page);
  await expect(card.locator(".draft-card-title")).toHaveText("Watch BTCUSDT · M15");
  await holdLast(page, ".draft-watch", 400);
  expect(posted).toHaveLength(0);
  await holdLast(page, ".draft-watch", 1300);
  await expect(card.locator(".draft-card-done")).toContainText("Watching BTCUSDT on M15");
  expect(posted[0]).toMatchObject({ level: "A2", timeframe: "M15", symbol: "BTCUSDT" });
});

test("a price watch from the chat: alert with the draft saved only after a 1 s hold", async ({
  page,
}) => {
  await open(page, ADA);
  await page.route(/\/api\/account\/hub\/assistant_chat/, (r) => {
    const body = {
      text: "I can watch Bitcoin for you.",
      cards: [
        {
          kind: "price_watch",
          symbol: "BTCUSDT",
          op: "above",
          price: 105,
          side: "BUY",
          sl: 95,
          tp: 120,
        },
      ],
    };
    return r.fulfill({
      json: { content: [{ type: "text", text: JSON.stringify(body) }], structuredContent: body },
    });
  });
  const posted: Record<string, unknown>[] = [];
  await page.route("**/api/account/alerts", (r) => {
    posted.push(r.request().postDataJSON() as Record<string, unknown>);
    return r.fulfill({ status: 201, json: { alert: { id: "a1" } } });
  });
  await say(page, "watch bitcoin, when it hits 105 then buy");
  const card = lastCard(page);
  await expect(card.locator(".draft-card-title")).toContainText("Watch BTCUSDT · above", {
    timeout: 15_000,
  });
  await holdLast(page, ".draft-watch", 400);
  expect(posted).toHaveLength(0);
  await holdLast(page, ".draft-watch", 1300);
  await expect(card.locator(".draft-card-done")).toContainText("Watching BTCUSDT");
  expect(posted[0]).toMatchObject({ symbol: "BTCUSDT", op: "above", price: "105" });
  expect((posted[0]!.then as Record<string, unknown>).stop).toBe("95");
});

test("close all needs a 1 second hold", async ({ page }) => {
  await open(page, null);
  await say(page, "múc 0.01 bít cắt lỗ 90 chốt 110");
  await expect(lastCard(page).locator(".draft-card-line")).toContainText("passes the risk gate", {
    timeout: 15_000,
  });
  await holdLast(page, ".draft-send", 700);
  await expect(lastCard(page).locator(".draft-card-done")).toBeVisible();

  await say(page, "xả hết");
  const card = lastCard(page);
  await expect(card.locator(".draft-card-title")).toHaveText("Close all paper positions");
  await holdLast(page, ".draft-close", 500);
  await expect(card.locator(".draft-card-done")).toBeHidden();
  await holdLast(page, ".draft-close", 1200);
  await expect(card.locator(".draft-card-done")).toBeVisible();
  await page.locator(".trader-rail-item[data-section=market]").click();
  await expect(openRows(page)).toHaveCount(0);
});

test("an unknown word is asked once, saved through ID, and listed in the dictionary", async ({
  page,
}) => {
  const calls = await open(page, ADA, (text) =>
    text.startsWith("short")
      ? {
          structuredContent: {
            kind: "order",
            side: "SELL",
            symbol: "BTCUSDT",
            lots: 0.02,
            confidence: 0.9,
          },
        }
      : null,
  );
  await expect(page.locator(".dict-note")).toBeHidden();
  await say(page, "kim loại hôm nay sao");
  await expect(page.locator(".chat-msg[data-who=assistant]").last()).toContainText(
    'What does "kim loại" mean? I will remember it.',
  );
  const chips = page.locator(".chat-chips").last();
  await expect(chips.locator(".chat-chip")).toHaveText([
    "XAUUSD",
    "XAGUSD",
    "BTCUSDT",
    "Show price",
    "Skip",
  ]);
  await chips.getByRole("button", { name: "XAUUSD" }).click();
  await expect(
    page.locator(".chat-msg[data-who=assistant]").filter({ hasText: "Saved:" }),
  ).toHaveText('Saved: "kim loại" = XAUUSD.');
  expect(calls.puts).toHaveLength(1);
  expect(decodeURIComponent(calls.puts[0]!.url)).toMatch(/\/api\/account\/lexicon\/kim loại$/);
  expect(calls.puts[0]!.body).toEqual({ kind: "symbol", meaning: "XAUUSD" });
  await expect(page.locator(".chat-chips")).toHaveCount(0);
  await expect(page.locator(".learned-row").first()).toContainText('"kim loại"');

  // The hub reader answers when it is up and sure.
  await say(page, "short me some coin please");
  await expect(lastCard(page).locator(".draft-card-title")).toHaveText("Draft · Sell 0.02 BTCUSDT");

  await page.getByRole("tab", { name: "Dictionary" }).click();
  const row = page.locator('.dict-table tr[data-word="kim loại"]');
  await expect(row).toContainText("XAUUSD");
  await expect(row.locator(".layer-badge")).toHaveText("yours");
  await expect(page.locator('.dict-table tr[data-word="múc"] td').last()).toHaveText("shared");
});

test("signed out, the dictionary keeps words in this browser; add and delete", async ({ page }) => {
  await open(page, null);
  await page.getByRole("tab", { name: "Dictionary" }).click();
  await expect(page.locator(".dict-note")).toHaveText(
    "Sign in to keep your words on every device.",
  );
  await page.getByRole("button", { name: "+ Add word" }).click();
  await page.locator(".dict-editor input[name=word]").fill("vô");
  await page.locator(".dict-editor select[name=kind]").selectOption("action");
  await page.locator(".dict-editor select[name=action]").selectOption("BUY");
  await page.locator(".dict-editor").getByRole("button", { name: "Save" }).click();
  const row = page.locator('.dict-table tr[data-word="vô"]');
  await expect(row).toContainText("buy (market)");
  const stored = await page.evaluate(() => localStorage.getItem("glot.lexicon.v1"));
  expect(JSON.parse(stored!)[0]).toMatchObject({ word: "vô", kind: "action", meaning: "BUY" });
  await row.getByRole("button", { name: 'Delete "vô"' }).click();
  await expect(row).toHaveCount(0);

  const result = await new AxeBuilder({ page })
    .include(".assistant-section")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
  ).toEqual([]);
});

test("signed in, the chat note and the allowance button show once the account is known", async ({
  page,
}) => {
  await open(page, ADA);
  // Registered after open(): the newest route wins over its 404 catch-all; reload to read it.
  await page.route("**/api/account/hub/assistant_usage", (r) => {
    const body = { used: 6000, limit: 60000, left: 54000 };
    return r.fulfill({
      json: { content: [{ type: "text", text: JSON.stringify(body) }], structuredContent: body },
    });
  });
  await page.reload();
  await expect(page.locator(".chat-note")).toHaveText(
    "Understanding: TradeGlot reader for commands, chat mode for questions",
  );
  await expect(page.locator(".usage-btn")).toHaveText("10%");
});

test("a long chat scrolls inside its own box; the page stays in place", async ({ page }) => {
  await open(page, null);
  for (let i = 0; i < 8; i++) await say(page, "buy 0.01 btc sl 90 tp 110");
  await expect(page.locator(".draft-card")).toHaveCount(8);
  const log = page.locator(".chat-log");
  const atEnd = () =>
    log.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop < 2 && el.scrollTop > 0);
  const view = page.locator(".trader-section-view:visible");
  for (const [width, height] of [
    [1440, 900],
    [1280, 640],
    [1024, 768],
    [820, 1180],
  ] as const) {
    await page.setViewportSize({ width, height });
    const size = `${width}x${height}`;
    await view.evaluate((el) => (el.scrollTop = 0));
    await expect(page.locator(".chat-composer"), size).toBeInViewport({ ratio: 1 });
    // Nothing below the page's own content: one column still shows the cards under the chat.
    const extra = await view.evaluate((el) => {
      const end = Math.max(
        ...[...el.querySelectorAll(".assistant-main, .assistant-side")].map(
          (x) => x.getBoundingClientRect().bottom,
        ),
      );
      return el.scrollHeight - Math.max(el.clientHeight, end - el.getBoundingClientRect().top);
    });
    expect(extra, size).toBeLessThanOrEqual(1);
    if (width > 1100)
      expect(await view.evaluate((el) => el.scrollHeight - el.clientHeight), size).toBe(0);
  }
  // Leaving and coming back shows the latest message, not the oldest.
  await page.locator(".trader-rail-item[data-section=market]").click();
  await page.locator(".trader-rail-item[data-section=assistant]").click();
  await expect.poll(atEnd).toBe(true);
});
