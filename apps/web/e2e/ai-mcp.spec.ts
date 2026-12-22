import { expect, test } from "@playwright/test";

// A fake MCP server behind page.route: the drawer connects, offers its read-only tool and
// refuses the order tool.
test("MCP servers added in the AI drawer list only safe tools", async ({ page }) => {
  await page.route("https://mcp.example.test/mcp", async (route) => {
    const rpc = route.request().postDataJSON() as { id?: number; method: string };
    if (rpc.id === undefined) return route.fulfill({ status: 202, body: "" });
    const result =
      rpc.method === "tools/list"
        ? { tools: [{ name: "search_docs" }, { name: "place_order" }] }
        : { protocolVersion: "2025-06-18" };
    await route.fulfill({
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result }),
    });
  });
  await page.goto("");
  await page.goto(page.url() + "&ai=mock");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await page.locator("[data-action=ai-toggle]").click();
  const box = page.locator(".ai-drawer [data-ai-mcp]");
  await box.locator("summary").click();
  await box
    .locator(".ai-mcp-config")
    .fill('{"mcpServers":{"docs":{"url":"https://mcp.example.test/mcp"}}}');
  await box.locator("[data-action=ai-mcp-save]").click();
  const row = box.locator("[data-server=docs]");
  await expect(row).toContainText(/1 tools|1 công cụ/);
  await expect(row).toContainText("place_order");
  await expect(box.locator("summary")).toContainText(/1 tools|1 công cụ/);
});
