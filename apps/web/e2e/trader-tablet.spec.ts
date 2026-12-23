// Trader workspace on tablets (TB01): landscape 1024×768 keeps the ticket column, portrait
// 820×1180 opens the ticket as a sheet from the quick bar under the chart. The rail stays,
// controls are at least 44 px, and no section scrolls sideways. Mocked feed; nothing is sent.
import { expect, test, type Page } from "@playwright/test";
import { field, MARKET, send, ticket } from "./paper-helpers";

const SECTIONS = ["market", "scan", "portfolio", "inbox", "auto", "assistant", "account"] as const;

async function openTablet(page: Page, width: number, height: number, refs = false) {
  await page.addInitScript(() => localStorage.setItem("glot-studio.role", "trader"));
  await page.route("**/api/me", (r) => r.fulfill({ json: { user: null, providers: [] } }));
  await page.setViewportSize({ width, height });
  const engine = process.env.E2E_ENGINE ?? "mock";
  await page.goto(`?engine=${engine}&feed=mock${refs ? "&refs=TG:FX:XAUUSD" : ""}`);
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
}

async function pickMarket(page: Page) {
  await page.locator(".chart-data").selectOption(MARKET, { force: true });
  await expect(page.locator(".ticket-quick-side[data-side=BUY] .ticket-quick-price")).toHaveText(
    /^\d{2,3}\.\d{2}$/,
    { timeout: 15_000 },
  );
}

/** Document and the shown section view are no wider than the window. */
async function expectNoSideScroll(page: Page, what: string) {
  const widths = await page.evaluate(() => {
    const view = [...document.querySelectorAll<HTMLElement>(".trader-section-view")].find(
      (v) => v.offsetParent !== null && getComputedStyle(v).visibility !== "hidden",
    );
    return {
      doc: document.documentElement.scrollWidth,
      win: document.documentElement.clientWidth,
      view: view ? view.scrollWidth - view.clientWidth : 0,
    };
  });
  expect(widths.doc, `${what}: page width`).toBeLessThanOrEqual(widths.win);
  expect(widths.view, `${what}: section overflow`).toBeLessThanOrEqual(0);
}

const rail = (page: Page) => page.locator("nav.trader-rail");

for (const [width, height] of [
  [1024, 768],
  [820, 1180],
] as const) {
  test.describe(`${width}×${height}`, () => {
    test("the rail reaches every section with 44 px targets and nothing scrolls sideways", async ({
      page,
    }) => {
      await openTablet(page, width, height);
      await expect(rail(page)).toBeVisible();
      const items = rail(page).locator(".trader-rail-item");
      await expect(items).toHaveCount(7);
      for (const [i, id] of SECTIONS.entries()) {
        const item = items.nth(i);
        const box = await item.boundingBox();
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
        await item.click();
        await expect(item).toHaveAttribute("aria-current", "page");
        await expect(page).toHaveURL(new RegExp(`#trade/${id}`));
        await expectNoSideScroll(page, id);
      }
      for (const name of [/^Inbox/, /^Account: paper/]) {
        const box = await page.locator(".header").getByRole("button", { name }).boundingBox();
        expect(box!.height, String(name)).toBeGreaterThanOrEqual(44);
      }
    });
  });
}

test("1024×768: the ticket is a column beside the chart and the quick bar is hidden", async ({
  page,
}) => {
  await openTablet(page, 1024, 768);
  await page.locator(".chart-data").selectOption(MARKET, { force: true });
  await expect(ticket(page)).toBeVisible();
  await expect(page.locator(".ticket-quick")).toBeHidden();
  await expect(ticket(page).locator(".ticket-close")).toBeHidden();
  await expect(ticket(page).locator(".ticket-side[data-side=BUY] .ticket-side-price")).toHaveText(
    /^\d{2,3}\.\d{2}$/,
    { timeout: 15_000 },
  );
  for (const el of [
    send(page),
    field(page, "lots"),
    ticket(page).locator(".ticket-side").first(),
  ]) {
    const box = await el.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  await expectNoSideScroll(page, "market");
});

test("820×1180: the quick bar opens the ticket as a sheet; close and Esc shut it", async ({
  page,
}) => {
  await openTablet(page, 820, 1180);
  await pickMarket(page);
  await expect(ticket(page)).toBeHidden();
  const quickBuy = page.getByRole("group", { name: /Quick order/ }).locator("[data-side=BUY]");
  const quickSell = page.getByRole("group", { name: /Quick order/ }).locator("[data-side=SELL]");
  for (const b of [quickBuy, quickSell]) {
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }

  await quickSell.click();
  await expect(ticket(page)).toBeVisible();
  await expect(ticket(page).locator(".ticket-side[data-side=SELL]")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(ticket(page).locator(".ticket-side[data-side=SELL]")).toBeFocused();
  const sheet = (await ticket(page).boundingBox())!;
  expect(sheet.x + sheet.width).toBeLessThanOrEqual(820);
  await expectNoSideScroll(page, "sheet open");
  // The sheet opens nothing by itself: the send button still needs the gate and the hold.
  await expect(send(page)).toBeDisabled();

  const close = ticket(page).getByRole("button", { name: "Close the ticket" });
  expect((await close.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  await close.click();
  await expect(ticket(page)).toBeHidden();
  await expect(quickSell).toBeFocused();

  await quickBuy.click();
  await expect(ticket(page)).toBeVisible();
  await expect(ticket(page).locator(".ticket-side[data-side=BUY]")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(ticket(page)).toBeHidden();
  await expect(quickBuy).toBeFocused();
});

test("820×1180: a typed order from the command box opens the sheet with the draft", async ({
  page,
}) => {
  await openTablet(page, 820, 1180, true);
  await expect(ticket(page)).toBeHidden();
  await page.keyboard.press("ControlOrMeta+k");
  const dialog = page.getByRole("dialog", { name: "Find a symbol" });
  await dialog.getByRole("combobox").fill("buy 0.01 gold stop 4080");
  await expect(dialog.locator("[data-command=draft]")).toHaveAttribute("aria-selected", "true");
  await dialog.getByRole("combobox").press("Enter");
  await expect(ticket(page)).toBeVisible();
  await expect(field(page, "lots")).toHaveValue("0.01");
  await expect(field(page, "lots")).toBeFocused();
});

test("1024×768 in Vietnamese: the rail and the ticket read in Vietnamese", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("glot-studio.lang", "vi"));
  await openTablet(page, 1024, 768);
  await expect(rail(page).locator(".trader-rail-item")).toHaveText([
    "Giao dịch",
    "Thị trường",
    "Danh mục",
    "Cảnh báo",
    "Tự động",
    "Trợ lý",
    "Tài khoản",
  ]);
  await expect(ticket(page).locator(".ticket-title")).toHaveText("Phiếu lệnh");
  await expectNoSideScroll(page, "market vi");
});
