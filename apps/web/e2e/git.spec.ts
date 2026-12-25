import { expect, test, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { menuAction } from "./studio-helpers";

const sha = (s: string) =>
  createHash("sha1")
    .update(`blob ${Buffer.byteLength(s)}\0${s}`)
    .digest("hex");

/** A tiny GitHub API: one branch with a remote file, accepting one pushed commit. */
async function fakeGitHub(page: Page) {
  const remote = '// from GitHub\nindicator "Remote"\n';
  const pushed: { tree?: unknown; message?: string; auth?: string } = {};
  let head = "c0";
  await page.route("https://api.github.com/**", async (r) => {
    const url = new URL(r.request().url());
    const path = url.pathname.replace("/repos/me/strategies", "");
    const method = r.request().method();
    pushed.auth = r.request().headers()["authorization"];
    const json = (body: unknown) => r.fulfill({ json: body });
    if (method === "GET" && path === "") return json({ default_branch: "main" });
    if (method === "GET" && path === "/git/ref/heads/main") return json({ object: { sha: head } });
    if (method === "GET" && path.startsWith("/git/commits/")) return json({ tree: { sha: "t0" } });
    if (method === "GET" && path.startsWith("/git/trees/"))
      return json({
        tree: [{ path: "src/remote.glot", type: "blob", sha: sha(remote), size: remote.length }],
      });
    if (method === "GET" && path.startsWith("/git/blobs/"))
      return json({ content: Buffer.from(remote).toString("base64"), encoding: "base64" });
    if (method === "POST" && path === "/git/trees") {
      pushed.tree = r.request().postDataJSON();
      return json({ sha: "t1" });
    }
    if (method === "POST" && path === "/git/commits") {
      pushed.message = (r.request().postDataJSON() as { message: string }).message;
      return json({ sha: "c1" });
    }
    if (method === "PATCH" && path === "/git/refs/heads/main") {
      head = "c1";
      return json({});
    }
    return r.fulfill({ status: 404, json: { message: "Not Found" } });
  });
  return pushed;
}

test("connects a GitHub repository, pulls its files and pushes local edits", async ({ page }) => {
  const pushed = await fakeGitHub(page);
  await page.goto("");
  await expect(page.locator("body[data-ready=true]")).toBeAttached({ timeout: 20_000 });
  await menuAction(page, "git");
  const dialog = page.locator("dialog.git");
  await expect(dialog.getByRole("link", { name: /Create a token|Tạo token/ })).toHaveAttribute(
    "href",
    /personal-access-tokens/,
  );
  // Links take the theme's accent, not the browser's dark blue.
  await expect(dialog.locator("a").first()).not.toHaveCSS("color", "rgb(0, 0, 238)");
  await dialog.locator("input[name=git-token]").fill("github_pat_test");
  await dialog.locator("[data-action=git-save-token]").click();
  await dialog.locator("input[name=git-repo]").fill("https://github.com/me/strategies");
  await dialog.locator("[data-action=git-connect]").click();
  await expect(dialog.locator(".git-status")).toContainText(/1 updated|1 cập nhật/);
  expect(pushed.auth).toBe("Bearer github_pat_test");
  await expect(page.locator(".file-open[title='src/remote.glot']")).toBeAttached();

  // The starter files exist only here, so they are pushed as additions in one commit.
  await expect(dialog.locator(".git-changes li").first()).toContainText(/^A /);
  await dialog.locator("input[name=git-message]").fill("First sync");
  await dialog.locator("[data-action=git-push]").click();
  await expect(dialog.locator(".git-status")).toContainText(/Pushed|Đã đẩy/);
  expect(pushed.message).toBe("First sync");
  const tree = pushed.tree as { base_tree: string; tree: { path: string }[] };
  expect(tree.base_tree).toBe("t0");
  expect(tree.tree.map((e) => e.path)).not.toContain("src/remote.glot");
  await expect(dialog).toContainText(/No changes|Không có thay đổi/);
});
