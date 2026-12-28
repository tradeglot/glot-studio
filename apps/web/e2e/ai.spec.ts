import { expect, test } from "@playwright/test";

// `?ai=mock` uses the scripted provider: it reads the file and proposes one header comment.
test("AI edits arrive as a diff and apply only after Accept", async ({ page }) => {
  await page.goto("");
  await page.goto(page.url() + "&ai=mock");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.getByRole("button", { name: "src/sma-cross-strategy.glot" }).click();
  await page.locator("[data-action=ai-toggle]").click();
  const drawer = page.locator(".ai-drawer");
  await expect(drawer).toBeVisible();
  await expect(drawer.locator(".ai-limits")).toContainText(/live|thật/);

  await drawer.locator(".ai-input").fill("/explain");
  await drawer.locator("[data-action=ai-send]").click();
  const card = drawer.locator(".ai-diff");
  await expect(card).toBeVisible();
  await expect(drawer.locator(".ai-assistant .ai-meta")).toContainText("Mock · mock-assistant");
  const lines = page.locator(".monaco-editor .view-lines");
  await expect(lines).not.toContainText("Reviewed with the AI assistant");

  await card.locator("[data-action=accept-hunk]").click();
  await expect(lines).toContainText("Reviewed with the AI assistant");
  await expect(drawer).toContainText(/no errors|không có lỗi/);
});

test("rejecting an AI edit leaves the file unchanged", async ({ page }) => {
  await page.goto("");
  await page.goto(page.url() + "&ai=mock");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator("[data-action=ai-toggle]").click();
  const drawer = page.locator(".ai-drawer");
  await drawer.locator(".ai-input").fill("add a comment");
  await drawer.locator("[data-action=ai-send]").click();
  await drawer.locator(".ai-diff [data-action=reject-hunk]").click();
  await expect(drawer.locator(".ai-diff-status")).toContainText(/Rejected|từ chối/);
  await expect(page.locator(".monaco-editor .view-lines")).not.toContainText("Reviewed with");
});

test("each provider keeps its own key and model", async ({ page }) => {
  await page.route(/googleapis\.com|anthropic\.com|openai\.com|deepseek\.com/, (r) =>
    r.fulfill({ status: 401, body: '{"error":{"message":"no network in tests"}}' }),
  );
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator("[data-action=ai-toggle]").click();
  const drawer = page.locator(".ai-drawer");
  await drawer.locator("select.ai-provider").selectOption("gemini");
  await expect(drawer.getByPlaceholder("AIza…")).toBeVisible();
  await expect(drawer.getByRole("link", { name: /Get a key|Lấy khoá/ })).toHaveAttribute(
    "href",
    /aistudio\.google\.com/,
  );
  await drawer.getByPlaceholder("AIza…").fill("test-key");
  await drawer.getByRole("button", { name: /Save key|Lưu khoá/ }).click();
  const model = drawer.locator("input.ai-model");
  await expect(model).toHaveValue(/^gemini-/);
  await model.fill("gemini-test-model");
  await model.press("Enter");
  await model.blur();

  await drawer.locator("select.ai-provider").selectOption("deepseek");
  await expect(drawer.getByPlaceholder("sk-…")).toBeVisible();
  await page.reload();
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator("[data-action=ai-toggle]").click();
  await expect(drawer.locator("select.ai-provider")).toHaveValue("deepseek");
  await drawer.locator("select.ai-provider").selectOption("gemini");
  await expect(drawer.locator("input.ai-model")).toHaveValue("gemini-test-model");
});

test("AI on your computer lists the local server's models without a key", async ({ page }) => {
  await page.route("http://localhost:11434/v1/models", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: '{"data":[{"id":"llama3"},{"id":"qwen3:30b"}]}',
    }),
  );
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator("[data-action=ai-toggle]").click();
  const drawer = page.locator(".ai-drawer");
  await drawer.locator("select.ai-provider").selectOption("local");
  await expect(drawer.locator("input.ai-local-url")).toHaveValue("http://localhost:11434/v1");
  await expect(drawer.locator("[data-ai-local]")).toContainText(/2/);
  await expect(drawer.locator("input.ai-model")).toHaveValue("qwen3:30b");
  await drawer.locator("input.ai-local-url").fill("ftp://nope");
  await drawer.locator("input.ai-local-url").press("Enter");
  await drawer.locator("input.ai-local-url").blur();
  await expect(drawer.locator("[data-ai-local]")).toContainText(/http/);
});

const quota = (left: number, siteOpen = true) => ({
  left,
  limit: 10,
  resetsAt: "2026-12-05T00:00:00Z",
  siteOpen,
});

test("the free tier answers with no key through /api/ai/free", async ({ page }) => {
  let sent: { messages?: unknown[]; tools?: unknown[] } = {};
  await page.route("**/api/ai/free/quota", (r) => r.fulfill({ json: { quota: quota(10) } }));
  await page.route("**/api/ai/free", async (r) => {
    sent = r.request().postDataJSON() as typeof sent;
    await r.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        model: "m1",
        choices: [
          {
            finish_reason: "stop",
            message: { role: "assistant", content: "A moving-average crossover strategy." },
          },
        ],
        quota: quota(9),
      }),
    });
  });
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator("[data-action=ai-toggle]").click();
  const drawer = page.locator(".ai-drawer");
  await expect(drawer.locator("select.ai-provider")).toHaveValue("free");
  await expect(drawer.locator("[data-ai-free]")).toContainText(/same AI|cùng một AI/);
  await expect(drawer.locator(".ai-quota")).toContainText(/10 of 10|10\/10/);
  await expect(drawer.locator("input[type=password]")).toHaveCount(0);
  await drawer.locator(".ai-input").fill("what does this file do?");
  await drawer.locator("[data-action=ai-send]").click();
  await expect(drawer.locator(".ai-assistant").last()).toContainText("moving-average crossover");
  await expect(drawer.locator(".ai-assistant .ai-meta").last()).toContainText("TradeGlot free · ");
  await expect(drawer.locator(".ai-quota")).toContainText(/9 of 10|9\/10/);
  expect(sent.messages?.length).toBeGreaterThan(1);
  expect(sent.tools?.length).toBeGreaterThan(0);
});

test("a used-up free allowance shows a clear message", async ({ page }) => {
  await page.route("**/api/ai/free", (r) =>
    r.fulfill({
      status: 429,
      json: {
        error: { message: "free AI: today's requests for your address are used up" },
        quota: quota(0),
      },
    }),
  );
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator("[data-action=ai-toggle]").click();
  const drawer = page.locator(".ai-drawer");
  await drawer.locator(".ai-input").fill("hello");
  await drawer.locator("[data-action=ai-send]").click();
  await expect(drawer).toContainText("requests for your address are used up");
  await expect(drawer.locator(".ai-quota")).toContainText(/All 10 free requests|hết 10 lượt/);
});

test("signed in, the free tier shows the share of the account's AI allowance", async ({ page }) => {
  let own = {
    unit: "tokens",
    left: 30_000,
    limit: 40_000,
    resetsAt: null,
    siteOpen: true,
  } as object;
  await page.route("**/api/ai/free/quota", (r) => r.fulfill({ json: { quota: own } }));
  const open = async () => {
    await page.goto("");
    await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
    await page.locator("[data-action=ai-toggle]").click();
    return page.locator(".ai-drawer .ai-quota");
  };
  await expect(await open()).toContainText("25% of your AI allowance used");
  own = { ...own, left: 0, resetsAt: "2026-12-05T00:00:00Z" };
  await expect(await open()).toContainText("AI allowance is used up");
  // The server's two windows, as in the phone app: one line, opened to a bar for each.
  const session = { used: 4_800, limit: 40_000, left: 35_200, resetsAt: "2026-12-05T00:00:00Z" };
  own = { ...own, left: 35_200, session, week: { ...session, used: 10_000, limit: 250_000 } };
  await open();
  const windows = page.locator(".ai-drawer .ai-usage");
  await expect(windows.locator("summary")).toHaveText("Allowance: 5 hours 12% · week 4%");
  await windows.locator("summary").click();
  await expect(windows.locator(".usage-bar")).toHaveCount(2);
  await expect(windows).toContainText("4,800 / 40,000 tokens");
});
