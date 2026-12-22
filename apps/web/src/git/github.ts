// GitHub REST calls for project sync, straight from the browser (api.github.com allows CORS), with
// the user's own token. Only the repository contents endpoints of one repository are used.
export const GITHUB_API = "https://api.github.com";

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface RemoteHead {
  commit: string;
  tree: string;
}

export interface RemoteFile {
  path: string;
  sha: string;
  size: number;
}

export interface Change {
  path: string;
  /** New text, or null to delete the file. */
  content: string | null;
}

export class GitHubRepo {
  constructor(
    private readonly token: string,
    readonly owner: string,
    readonly name: string,
  ) {}

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${GITHUB_API}/repos/${this.owner}/${this.name}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) {
      let message = `HTTP ${res.status}`;
      try {
        message = (JSON.parse(text) as { message?: string }).message ?? message;
      } catch {
        // keep the status
      }
      throw new GitHubError(res.status, message);
    }
    return (text ? JSON.parse(text) : {}) as T;
  }

  async defaultBranch(): Promise<string> {
    return (await this.call<{ default_branch: string }>("GET", "")).default_branch;
  }

  /** The branch's latest commit, or null when the repository has no commits yet. */
  async head(branch: string): Promise<RemoteHead | null> {
    try {
      const ref = await this.call<{ object: { sha: string } }>(
        "GET",
        `/git/ref/heads/${encodeURIComponent(branch)}`,
      );
      const c = await this.call<{ tree: { sha: string } }>("GET", `/git/commits/${ref.object.sha}`);
      return { commit: ref.object.sha, tree: c.tree.sha };
    } catch (e) {
      if (e instanceof GitHubError && (e.status === 404 || e.status === 409)) return null;
      throw e;
    }
  }

  async files(tree: string): Promise<RemoteFile[]> {
    const r = await this.call<{
      tree: { path: string; type: string; sha: string; size?: number }[];
      truncated?: boolean;
    }>("GET", `/git/trees/${tree}?recursive=1`);
    if (r.truncated) throw new GitHubError(413, "the repository is too large to sync here");
    return r.tree
      .filter((e) => e.type === "blob")
      .map((e) => ({ path: e.path, sha: e.sha, size: e.size ?? 0 }));
  }

  async text(sha: string): Promise<string> {
    const b = await this.call<{ content: string; encoding: string }>("GET", `/git/blobs/${sha}`);
    const bin = atob(b.content.replace(/\n/g, ""));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  }

  /** One commit with every change on top of `parent`; fails when the branch moved meanwhile. */
  async commit(
    branch: string,
    parent: RemoteHead | null,
    changes: Change[],
    message: string,
  ): Promise<RemoteHead> {
    const tree = await this.call<{ sha: string }>("POST", "/git/trees", {
      ...(parent ? { base_tree: parent.tree } : {}),
      tree: changes.map((c) =>
        c.content === null
          ? { path: c.path, mode: "100644", type: "blob", sha: null }
          : { path: c.path, mode: "100644", type: "blob", content: c.content },
      ),
    });
    const commit = await this.call<{ sha: string }>("POST", "/git/commits", {
      message,
      tree: tree.sha,
      parents: parent ? [parent.commit] : [],
    });
    if (parent) {
      await this.call("PATCH", `/git/refs/heads/${encodeURIComponent(branch)}`, {
        sha: commit.sha,
        force: false,
      });
    } else {
      await this.call("POST", "/git/refs", { ref: `refs/heads/${branch}`, sha: commit.sha });
    }
    return { commit: commit.sha, tree: tree.sha };
  }
}
