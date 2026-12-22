import { describe, expect, it } from "vitest";
import type { Change, GitHubRepo, RemoteHead } from "../src/git/github";
import { pull, push, resolve, type SyncProject } from "../src/git/run";
import { blobSha } from "../src/git/sha";
import { parseRepo, planPush, type SyncLink } from "../src/git/sync";

/** In-memory stand-in for one GitHub branch. */
class FakeRepo {
  files = new Map<string, string>();
  n = 0;
  headSha = "c0";
  async head(): Promise<RemoteHead> {
    return { commit: this.headSha, tree: `t-${this.headSha}` };
  }
  async files_() {
    return Promise.all(
      [...this.files].map(async ([path, c]) => ({ path, sha: await blobSha(c), size: c.length })),
    );
  }
  async text(sha: string) {
    for (const c of this.files.values()) if ((await blobSha(c)) === sha) return c;
    throw new Error("no blob");
  }
  async commit(_b: string, _p: RemoteHead, changes: Change[]): Promise<RemoteHead> {
    for (const c of changes) {
      if (c.content === null) this.files.delete(c.path);
      else this.files.set(c.path, c.content);
    }
    this.headSha = `c${++this.n}`;
    return this.head();
  }
  /** Someone else pushes. */
  remoteEdit(path: string, text: string | null) {
    if (text === null) this.files.delete(path);
    else this.files.set(path, text);
    this.headSha = `c${++this.n}`;
  }
}

const asRepo = (r: FakeRepo) =>
  ({
    ...r,
    head: () => r.head(),
    files: () => r.files_(),
    text: (s: string) => r.text(s),
    commit: r.commit.bind(r),
  }) as unknown as GitHubRepo;

function project(init: Record<string, string>): SyncProject {
  const files = new Map(Object.entries(init));
  return {
    files,
    write: async (p, t) => void files.set(p, t),
    remove: async (p) => void files.delete(p),
  };
}

const link0: SyncLink = { owner: "me", name: "r", branch: "main", commit: null, base: {} };

describe("git sync", () => {
  it("computes git blob ids", async () => {
    expect(await blobSha("hello\n")).toBe("ce013625030ba8dba906f756967f9e9ca394464a");
  });

  it("reads owner/name, URLs and SSH remotes", () => {
    expect(parseRepo("me/repo")).toEqual({ owner: "me", name: "repo" });
    expect(parseRepo("https://github.com/me/repo.git")).toEqual({ owner: "me", name: "repo" });
    expect(parseRepo("git@github.com:me/my.repo.git")).toEqual({ owner: "me", name: "my.repo" });
    expect(parseRepo("not a repo")).toBeNull();
  });

  it("pulls new files, pushes local edits as one commit and skips unsynced files", async () => {
    const fake = new FakeRepo();
    fake.files.set("src/a.glot", "a1");
    fake.files.set("logo.png", "binary");
    const gh = asRepo(fake);
    const p = project({ "src/local.glot": "mine" });
    const first = await pull(gh, link0, p);
    expect(first.taken).toEqual(["src/a.glot"]);
    expect(p.files.get("src/a.glot")).toBe("a1");
    expect(p.files.has("logo.png")).toBe(false);

    p.files.set("src/a.glot", "a2");
    const pushed = await push(gh, first.link, p, "edit");
    expect(pushed.pushed).toBe(2);
    expect(fake.files.get("src/a.glot")).toBe("a2");
    expect(fake.files.get("src/local.glot")).toBe("mine");
    expect(planPush(p.files, pushed.link.base, pushed.link.base)).toEqual([]);
  });

  it("refuses to push over newer remote commits", async () => {
    const fake = new FakeRepo();
    fake.files.set("a.glot", "1");
    const p = project({});
    const { link } = await pull(asRepo(fake), link0, p);
    fake.remoteEdit("b.glot", "theirs");
    p.files.set("a.glot", "2");
    await expect(push(asRepo(fake), link, p, "x")).rejects.toThrow("behind");
  });

  it("keeps local edits when only the local side changed", async () => {
    const fake = new FakeRepo();
    fake.files.set("a.glot", "1");
    const p = project({});
    const { link } = await pull(asRepo(fake), link0, p);
    p.files.set("a.glot", "local");
    const again = await pull(asRepo(fake), link, p);
    expect(again.conflicts).toEqual([]);
    expect(p.files.get("a.glot")).toBe("local");
  });

  it("lists files changed on both sides and lets the user pick", async () => {
    const fake = new FakeRepo();
    fake.files.set("a.glot", "1");
    fake.files.set("b.glot", "1");
    const p = project({});
    const { link } = await pull(asRepo(fake), link0, p);
    p.files.set("a.glot", "mine");
    p.files.set("b.glot", "mine");
    fake.remoteEdit("a.glot", "theirs");
    fake.remoteEdit("b.glot", "theirs");
    const r = await pull(asRepo(fake), link, p);
    expect(r.conflicts.sort()).toEqual(["a.glot", "b.glot"]);
    expect(p.files.get("a.glot")).toBe("mine");
    await expect(push(asRepo(fake), r.link, p, "x")).rejects.toThrow("conflicts");
    let l = await resolve(asRepo(fake), r.link, p, "a.glot", "theirs");
    l = await resolve(asRepo(fake), l, p, "b.glot", "mine");
    expect(p.files.get("a.glot")).toBe("theirs");
    const pushed = await push(asRepo(fake), l, p, "x");
    expect(pushed.pushed).toBe(1);
    expect(fake.files.get("b.glot")).toBe("mine");
  });

  it("removes files deleted on GitHub and pushes local deletions", async () => {
    const fake = new FakeRepo();
    fake.files.set("a.glot", "1");
    fake.files.set("b.glot", "1");
    const p = project({});
    let { link } = await pull(asRepo(fake), link0, p);
    fake.remoteEdit("a.glot", null);
    ({ link } = await pull(asRepo(fake), link, p));
    expect(p.files.has("a.glot")).toBe(false);
    p.files.delete("b.glot");
    await push(asRepo(fake), link, p, "rm");
    expect(fake.files.has("b.glot")).toBe(false);
  });
});
