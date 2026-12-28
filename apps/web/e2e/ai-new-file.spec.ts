// A new strategy arrives as a new file, compiled before the user sees it; the samples stay as
// they are. The free model is answered by the test. Runs with the mock and the real engine.
import { expect, test } from "@playwright/test";
import { GLOT_EXAMPLE } from "../src/ai/glot-notes";

const FREE = "**/api/ai/free";
const PATH = "src/ema-zones.glot";

test("broken code is fixed first, then accepted as a new file", async ({ page }) => {
  const broken = GLOT_EXAMPLE.replace("let atr = ta.atr(14)", "let atr = ta.atr(14");
  const call = (name: string, args: object) => ({
    message: {
      tool_calls: [{ id: name, function: { name, arguments: JSON.stringify(args) } }],
    },
    finish_reason: "tool_calls",
  });
  const turns = [
    call("write_file", { path: PATH, summary: "EMA cross at zones", content: broken }),
    call("apply_edit", {
      path: PATH,
      summary: "EMA cross at zones",
      edits: [{ old: "let atr = ta.atr(14", new: "let atr = ta.atr(14)" }],
    }),
    { message: { content: "Review the new file." }, finish_reason: "stop" },
  ];
  const sent: string[] = [];
  await page.route("**/api/ai/free/quota", (r) => r.fulfill({ json: { quota: null } }));
  await page.route(FREE, (r) => {
    sent.push(r.request().postData() ?? "");
    return r.fulfill({ json: { choices: [turns.shift()] } });
  });
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator("[data-action=ai-toggle]").click();
  const drawer = page.locator(".ai-drawer");
  await drawer.locator("select.ai-provider").selectOption("free");
  await drawer.locator(".ai-input").fill("write an EMA strategy");
  await drawer.locator("[data-action=ai-send]").click();

  await expect(drawer.locator(".ai-assistant")).toContainText("Review the new file.");
  expect(sent[1]).toContain("GLT-E0001");
  const card = drawer.locator(".ai-diff");
  await expect(card).toHaveCount(1);
  await expect(card.locator(".ai-diff-new")).toHaveText(/New file|Tệp mới/);
  await expect(card.locator(".ai-diff-errors")).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/new-file.png` });

  await expect(card.locator(".ai-explain-lines > li").first()).toBeVisible();
  await card.locator("[data-action=accept-hunk]").click();
  await expect(card.locator(".ai-diff-status")).toContainText(PATH);
  await expect(page.getByRole("tab", { name: "ema-zones.glot" })).toBeVisible();
  await expect(page.locator(".monaco-editor .view-lines")).toContainText("EMA cross");
  await expect(drawer).toContainText(/no errors|không có lỗi/);
  // One more press keeps it on the chart when another file is opened.
  await drawer.locator("[data-action=ai-to-chart]").click();
  await expect(drawer.locator("[data-action=ai-to-chart]")).toHaveCount(0);
  await page.getByRole("tab", { name: "ema-cross.glot" }).click();
  await expect(page.locator(`.study-row[data-path="${PATH}"]`)).toBeVisible();
});
