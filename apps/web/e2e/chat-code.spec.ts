// A program the assistant wrote in the chat goes on the chart or into the library with one press.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fakeLibrary } from "./library-helpers";

const INDICATOR = `glot 0.3

indicator "Fast line" (overlay = true)
input len = 9 (title = "Length", min = 2)
plot(ta.ema(close, len), "EMA")
`;
const STRATEGY = `glot 0.3

strategy "EMA 9/21" (overlay = true)
let fast = ta.ema(close, 9)
let slow = ta.ema(close, 21)
let atr = ta.atr(14)
if fast crosses_over slow and position.size == 0 {
    trade.buy(size = risk_pct(1%), sl = dist.price(2.0 * atr), id = "L")
}
if fast crosses_under slow and position.side == buy {
    trade.close("L")
}
plot(fast, "EMA 9")
plot(slow, "EMA 21")
`;
const ADA = {
  id: "u1",
  email: "ada@example.com",
  displayName: "Ada",
  avatarUrl: null,
  tier: "free",
};

async function ask(page: Page, name: string, source: string, lang = "en"): Promise<void> {
  await fakeLibrary(page);
  await page.addInitScript((l) => {
    localStorage.setItem("glot-studio.role", "trader");
    localStorage.setItem("glot.trader.morning", new Date().toDateString());
    localStorage.setItem("glot-studio.lang", l);
  }, lang);
  await page.route("**/api/me", (r) =>
    r.fulfill({
      json: { user: ADA, providers: ["github"], signInOrigin: "https://id.example.test" },
    }),
  );
  await page.route("**/api/account/**", (r) => r.fulfill({ status: 404, json: {} }));
  await page.route("**/api/account/lexicon", (r) => r.fulfill({ json: { words: [], max: 500 } }));
  await page.route(/\/api\/account\/hub\/assistant_chat/, (r) => {
    const body = {
      text: "Here is the program.",
      cards: [
        {
          kind: "report",
          title: "Glot code",
          subtitle: name,
          blocks: [{ type: "text", title: name, text: source }],
          code: { name, source, ok: true, url: "https://studio-preview.tradeglot.com/#share=x" },
        },
        {
          kind: "report",
          title: "What this code does",
          subtitle: "Read from the code itself.",
          blocks: [{ type: "text", text: "**Draws one line**" }],
        },
      ],
      usage: null,
    };
    return r.fulfill({
      json: { content: [{ type: "text", text: JSON.stringify(body) }], structuredContent: body },
    });
  });
  await page.goto(`?engine=${process.env.E2E_ENGINE ?? "mock"}&feed=mock#trade/assistant`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator(".chat-input").fill("write me a program");
  await page.locator(".chat-input").press("Enter");
  await expect(page.locator(".code-card")).toBeVisible({ timeout: 15_000 });
}

const shot = async (page: Page, name: string) => {
  if (process.env.CODE_SHOTS)
    await page.screenshot({ path: `${process.env.CODE_SHOTS}/${name}.png` });
};

test("saves the code to the library, once, and shows it there", async ({ page }) => {
  await ask(page, "fast-line.glot", INDICATOR);
  const card = page.locator(".code-card");
  await expect(card.locator("pre")).toHaveText(INDICATOR);
  await expect(page.locator(".areport-card").last()).toContainText("Draws one line");
  await shot(page, "chat");
  const axe = await new AxeBuilder({ page }).include(".code-card").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  await card.locator("[data-action=code-save]").click();
  await expect(card.locator("[data-action=code-save]")).toHaveText("Saved · See in library");
  await card.locator("[data-action=code-save]").click();
  const row = page.locator('.library-sample[data-path="src/fast-line.glot"]');
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute("aria-current", "true");
  await expect(row).toContainText("Fast line");
  await expect(page.locator(".library-published")).toContainText("not published");
  await shot(page, "library");
  // From there it goes on the chart, and the dialog makes room for it.
  await row.locator("[data-action=saved-add]").click();
  await expect(page.locator("dialog.dialog-library")).toHaveCount(0);
  await expect(page.locator('.study-row[data-path="src/fast-line.glot"]')).toBeVisible();
});

test("puts an indicator on the chart in one press, also after a reload", async ({ page }) => {
  await ask(page, "fast-line.glot", INDICATOR);
  await page.locator("[data-action=code-chart]").click();
  const row = page.locator('.study-row[data-path="src/fast-line.glot"]');
  await expect(row).toBeVisible();
  await expect(row).toContainText("Fast line");
  await expect(row.locator(".study-error")).toHaveCount(0);
  await expect(page.locator(".toast")).toContainText("is on the chart");
  await shot(page, "chart");
  await page.goto("?engine=mock&feed=mock#trade/assistant");
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await expect(page.locator("[data-action=code-chart]")).toHaveText("See it on the chart");
});

test("a strategy goes on the chart and is backtested, so its trades show", async ({ page }) => {
  await ask(page, "ema-9-21.glot", STRATEGY);
  await page.locator("[data-action=code-chart]").click();
  await expect(page.locator('.study-row[data-path="src/ema-9-21.glot"]')).toBeVisible();
  await expect(page.locator(".toast")).toContainText("A backtest shows where it buys and sells");
  // The sample prices have known costs, so nothing is asked; the trades go on the chart.
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(page.locator(".panel")).toContainText("Out-of-sample", { timeout: 15_000 });
  await shot(page, "strategy");
});

test("opens the code in the editor", async ({ page }) => {
  await ask(page, "fast-line.glot", INDICATOR);
  await page.locator("[data-action=code-open]").click();
  await expect(page.locator(".monaco-editor").first()).toContainText("Fast line");
});

test("says why when the program stops, in the chart's own page", async ({ page }) => {
  test.skip(process.env.E2E_ENGINE !== "wasm", "the mock engine runs any strategy");
  await ask(page, "ema-9-21.glot", STRATEGY.replace("dist.price(2.0 * atr)", "close - 2.0 * atr"));
  await page.locator("[data-action=code-chart]").click();
  await expect(page.locator(".toast[data-kind=problem]")).toContainText("stopped", {
    timeout: 15_000,
  });
});
