// `.glotpkg` in the Studio: "Pack" saves the active file as a signed source package
// (package/glotpkg.ts), "Open package" checks a package's hashes and signature and adds its
// source files to the project.
import type { EngineClient } from "@glot-studio/engine-client";
import { t } from "../i18n";
import { buildPackage, openPackage, type OpenedPackage } from "../package/glotpkg";
import { myKeyId } from "../package/signing";
import { copyPath } from "../workspace/share";
import type { Workspace } from "../workspace/workspace";
import { h } from "./dom";

const LICENSES = ["LicenseRef-AllRightsReserved", "MIT", "Apache-2.0"] as const;

function dialog(cls: string, title: string, ...body: (Node | string)[]): HTMLDialogElement {
  const d = h(
    "dialog",
    { class: `dialog ${cls}`, "aria-label": title },
    h("form", { method: "dialog" }, h("h2", {}, title), ...body),
  );
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

const short = (hash: string) => `${hash.slice(0, 15)}…`;

/** Pack dialog for the active `.glot` file. */
export function openPackDialog(ws: Workspace, engine: EngineClient | null): void {
  const entry = ws.active;
  const stem = (entry ?? "script")
    .split("/")
    .pop()!
    .replace(/\.glot$/, "");
  const slug =
    stem
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+/, "") || "script";
  const name = h("input", { name: "pkg-name", value: `me/${slug}`, spellcheck: "false" });
  const version = h("input", { name: "pkg-version", value: "0.1.0", spellcheck: "false" });
  const license = h(
    "select",
    { name: "pkg-license" },
    ...LICENSES.map((l) => h("option", { value: l }, t(`package.license.${l}`))),
  );
  const result = h("div", { class: "pkg-result", role: "status" });
  const pack = async () => {
    result.textContent = t("package.packing");
    try {
      if (!engine || !entry?.endsWith(".glot")) throw new Error(t("package.needGlot"));
      const r = await engine.pack({
        entry,
        name: name.value.trim(),
        version: version.value.trim(),
        license: license.value,
      });
      const built = await buildPackage(r);
      const file = `${r.manifest.name.replace("/", "-")}-${r.manifest.version}.glotpkg`;
      download(file, built.bytes);
      result.replaceChildren(
        h("p", {}, t("package.saved", { file })),
        h("p", { class: "muted" }, t("package.hash", { hash: short(built.packageHash) })),
        h(
          "p",
          { class: built.signed ? "pkg-signed" : "pkg-unsigned" },
          built.signed ? t("package.signedByYou") : t("package.unsignedNoKey"),
        ),
      );
    } catch (e) {
      result.replaceChildren(
        h("p", { class: "dialog-error" }, e instanceof Error ? e.message : String(e)),
      );
    }
  };
  dialog(
    "pack",
    t("package.title"),
    h("p", { class: "muted" }, t("package.intro", { file: entry ?? "" })),
    h("label", { class: "field" }, h("span", {}, t("package.name")), name),
    h("label", { class: "field" }, h("span", {}, t("package.version")), version),
    h("label", { class: "field" }, h("span", {}, t("package.license")), license),
    result,
    h(
      "div",
      { class: "dialog-actions" },
      h("button", { class: "btn", value: "close" }, t("common.close")),
      h(
        "button",
        {
          class: "btn btn-primary",
          type: "button",
          "data-action": "pack-save",
          onclick: () => void pack(),
        },
        t("package.save"),
      ),
    ),
  );
}

/** File picker for a `.glotpkg`, then the check result with "Add to project". */
export function pickPackage(ws: Workspace, onError: (m: string) => void): void {
  const input = h("input", { type: "file", accept: ".glotpkg", hidden: true });
  input.addEventListener("change", async () => {
    const f = input.files?.[0];
    input.remove();
    if (!f) return;
    try {
      showOpened(ws, await openPackage(new Uint8Array(await f.arrayBuffer())), f.name);
    } catch (e) {
      onError(
        t("package.bad", { file: f.name, reason: e instanceof Error ? e.message : String(e) }),
      );
    }
  });
  document.body.append(input);
  input.click();
}

async function showOpened(ws: Workspace, p: OpenedPackage, file: string): Promise<void> {
  const mine = p.keyId !== null && p.keyId === (await myKeyId());
  const sig =
    p.signature === "valid"
      ? t(mine ? "package.sig.mine" : "package.sig.valid", { key: (p.keyId ?? "").slice(0, 10) })
      : t(`package.sig.${p.signature}`);
  const tests = p.tests
    ? t("package.tests", { passed: String(p.tests.passed ?? "?"), count: String(p.tests.count) })
    : t("package.noTests");
  const paths = Object.keys(p.sources);
  const add = async () => {
    const existing = new Set(ws.files.keys());
    for (const path of paths) {
      const target = copyPath(path, existing);
      existing.add(target);
      await ws.create(target, p.sources[path]!);
    }
    d.close();
  };
  const d = dialog(
    "opened-package",
    t("package.openedTitle", { file }),
    h(
      "dl",
      { class: "pkg-facts" },
      h("dt", {}, t("package.name")),
      h("dd", {}, `${p.manifest.name} ${p.manifest.version}`),
      h("dt", {}, t("package.kind")),
      h("dd", {}, p.manifest.kind),
      h("dt", {}, t("package.signature")),
      h("dd", { class: p.signature === "valid" ? "pkg-signed" : "pkg-unsigned" }, sig),
      h("dt", {}, t("package.testsLabel")),
      h("dd", {}, tests),
      h("dt", {}, t("package.hashLabel")),
      h("dd", { class: "mono" }, short(p.packageHash)),
    ),
    p.manifest.compiler.bytecodeVersion === 0
      ? h("p", { class: "muted" }, t("package.source"))
      : "",
    h(
      "div",
      { class: "dialog-actions" },
      h("button", { class: "btn", value: "close" }, t("common.close")),
      h(
        "button",
        {
          class: "btn btn-primary",
          type: "button",
          "data-action": "package-add",
          disabled: paths.length === 0,
          onclick: () => void add(),
        },
        t("package.add", { count: String(paths.length) }),
      ),
    ),
  );
}

function download(name: string, bytes: Uint8Array): void {
  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: "application/vnd.tradeglot.glotpkg+zip" }),
  );
  const a = h("a", { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
