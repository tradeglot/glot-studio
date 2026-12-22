import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ready = (page: Page) =>
  expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });

const me = (user: unknown) => ({
  user,
  providers: ["github", "google"],
  signInOrigin: "https://id.tradeglot.com",
  aiLimits: { anon: 10, free: 20, pro: 100 },
});

test("signed out: Sign in offers the providers with a return link and the quota gain", async ({
  page,
}) => {
  await page.route("**/api/me", (r) => r.fulfill({ json: me(null) }));
  await page.goto("");
  await ready(page);
  await page.locator("[data-action=sign-in]").click();
  const dialog = page.locator("dialog.account-dialog");
  await expect(dialog).toContainText("20 free AI requests a day instead of 10");
  const href = await dialog.locator("[data-provider=github]").getAttribute("href");
  const u = new URL(href!);
  expect(u.origin + u.pathname).toBe("https://id.tradeglot.com/auth/github/start");
  expect(new URL(u.searchParams.get("return")!).origin).toBe(new URL(page.url()).origin);
  await expect(dialog.locator("[data-provider=google]")).toBeVisible();
  const r = await new AxeBuilder({ page })
    .include("dialog[open]")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    r.violations.map(
      (v) =>
        `${v.id}: ${v.nodes.map((n) => n.target.join(" ") + " " + n.failureSummary).join(" | ")}`,
    ),
  ).toEqual([]);
});

test("signed in: the name shows, and Sign out returns to the signed-out control", async ({
  page,
}) => {
  let signedIn = true;
  await page.route("**/api/me", (r) =>
    r.fulfill({
      json: me(
        signedIn
          ? {
              id: "u1",
              email: "ada@example.com",
              displayName: "Ada",
              avatarUrl: null,
              tier: "free",
            }
          : null,
      ),
    }),
  );
  await page.route("**/api/auth/sign-out", (r) => {
    signedIn = false;
    return r.fulfill({ json: { ok: true } });
  });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("?signin=ok");
  await ready(page);
  await expect(page).not.toHaveURL(/signin=/);
  // At phone width the header control must not widen the page.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.locator("[data-action=account]").click();
  await expect(page.locator("dialog.account-dialog")).toContainText("ada@example.com");
  await page.locator("[data-action=sign-out]").click();
  await expect(page.locator("[data-action=sign-in]")).toBeVisible();
});

test("accounts off: no sign-in control", async ({ page }) => {
  await page.route("**/api/me", (r) =>
    r.fulfill({ json: { user: null, providers: [], signInOrigin: null } }),
  );
  await page.goto("");
  await ready(page);
  await expect(page.locator("[data-account=off]")).toBeAttached();
  await expect(page.locator("[data-action=sign-in]")).toHaveCount(0);
});

test("a failed sign-in is reported", async ({ page }) => {
  await page.route("**/api/me", (r) => r.fulfill({ json: me(null) }));
  await page.goto("?signin=email_in_use");
  await ready(page);
  await expect(page.locator(".banner")).toContainText("already has a TradeGlot ID");
});

test("account dialog: devices, linking, cloud save and a token shown once", async ({ page }) => {
  const user = {
    id: "u1",
    email: "ada@example.com",
    displayName: "Ada",
    avatarUrl: null,
    tier: "free",
  };
  await page.route("**/api/me", (r) =>
    r.fulfill({ json: { ...me(user), methods: ["github", "google", "passkey"] } }),
  );
  await page.route("**/api/account/identities", (r) =>
    r.fulfill({ json: { identities: [{ provider: "github", createdAt: 1 }], passkeys: 0 } }),
  );
  await page.route("**/api/account/passkeys", (r) => r.fulfill({ json: { passkeys: [] } }));
  await page.route("**/api/account/sessions", (r) =>
    r.fulfill({
      json: {
        sessions: [
          { id: "s1", label: "Chrome", createdAt: 1, expiresAt: 2, current: true },
          { id: "s2", label: "Phone", createdAt: 1, expiresAt: 2, current: false },
        ],
      },
    }),
  );
  let saved: Record<string, unknown> | null = null;
  await page.route("**/api/account/projects", (r) =>
    r.fulfill({
      json: {
        projects: [],
        usage: {
          projects: 0,
          bytes: 0,
          maxBytes: 5_000_000,
          maxProjects: 50,
          projectMaxBytes: 1_000_000,
        },
      },
    }),
  );
  await page.route("**/api/account/projects/*", (r) => {
    saved = r.request().postDataJSON() as Record<string, unknown>;
    return r.fulfill({ json: { ok: true, version: 1 } });
  });
  let tokens: unknown[] = [];
  await page.route("**/api/account/tokens", (r) => {
    if (r.request().method() === "POST") {
      tokens = [{ id: "t1", name: "Claude", scopes: ["code"], createdAt: 1, lastUsedAt: null }];
      return r.fulfill({ status: 201, json: { id: "t1", token: "tgk_example_token_value" } });
    }
    return r.fulfill({ json: { tokens } });
  });
  await page.goto("");
  await ready(page);
  await page.locator("[data-action=account]").click();
  const d = page.locator("dialog.account-page");
  await expect(d).toContainText("Phone");
  await expect(d).toContainText("This device");
  const link = await d.locator("[data-link=google]").getAttribute("href");
  expect(new URL(link!).searchParams.get("link")).toBe("1");
  await d.locator("[data-action=cloud-save]").click();
  await expect(d).toContainText("Saved to your account.");
  expect(Object.keys((saved as unknown as { files: object }).files).length).toBeGreaterThan(0);
  await d.getByLabel("Token name").fill("Claude");
  await d.getByRole("button", { name: "Create token" }).click();
  await expect(d.locator("[data-token]")).toHaveText("tgk_example_token_value");
  const r = await new AxeBuilder({ page })
    .include("dialog[open]")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
  ).toEqual([]);
});
