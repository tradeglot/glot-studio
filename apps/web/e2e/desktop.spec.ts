// The page inside the desktop app: a made-up shell answers the commands apps/desktop answers.
import { expect, test, type Page } from "@playwright/test";
import { menuAction } from "./studio-helpers";

const ready = (page: Page) =>
  expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });

async function shell(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (window !== window.top) return;
    const w = window as unknown as Record<string, unknown>;
    const files: Record<string, string> = { "mine.glot": "// from disk\n" };
    const calls: string[] = [];
    w.disk = files;
    w.calls = calls;
    w.__GLOT_DESKTOP__ = { version: "0.1.0", os: "macos", folder: "/Users/ann/Glot Studio" };
    w.__TAURI_INTERNALS__ = {
      invoke: async (command: string, args: Record<string, string>) => {
        calls.push(command);
        if (command === "project_load")
          return {
            files: Object.entries(files).map(([path, content]) => ({ path, content })),
            skipped: [],
          };
        if (command === "project_write") files[args.path!] = args.content!;
        if (command === "sign_in") return { code: "c1", verifier: "v1" };
        return null;
      },
    };
  });
}

test("projects are files on disk, and changes from outside show on focus", async ({ page }) => {
  await shell(page);
  await page.goto("");
  await ready(page);
  await expect(page.locator(".monaco-editor").first()).toContainText("from disk");
  await expect(page.locator("body")).toContainText("Saved on this computer");
  await page.evaluate(() => {
    (window as unknown as { disk: Record<string, string> }).disk["mine.glot"] = "// outside\n";
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.locator(".monaco-editor").first()).toContainText("outside");
  await menuAction(page, "settings");
  const box = page.locator("[data-desktop=macos]");
  await expect(box).toContainText("/Users/ann/Glot Studio");
  await box.locator("[data-action=desktop-folder]").click();
  const calls = await page.evaluate(() => (window as unknown as { calls: string[] }).calls);
  expect(calls).toContain("project_show");
});

test("signs in through the person's own browser", async ({ page }) => {
  await shell(page);
  let user: unknown = null;
  await page.route("**/api/me", (r) =>
    r.fulfill({
      json: { user, providers: ["google"], methods: ["google"], signInOrigin: "https://id.test" },
    }),
  );
  await page.route("**/api/auth/desktop/finish", async (r) => {
    expect(r.request().postDataJSON()).toEqual({ code: "c1", verifier: "v1" });
    user = {
      id: "u1",
      email: "ann@example.com",
      displayName: "Ann",
      avatarUrl: null,
      tier: "free",
    };
    await r.fulfill({ json: { ok: true } });
  });
  await page.goto("");
  await ready(page);
  await page.locator("[data-action=sign-in]").click();
  const dialog = page.locator("dialog.account-dialog");
  await expect(dialog.locator("[data-provider]")).toHaveCount(1);
  await dialog.locator("[data-provider=browser]").click();
  await expect(page.locator("[data-action=account]")).toContainText("Ann");
  await expect(dialog).toHaveCount(0);
});
