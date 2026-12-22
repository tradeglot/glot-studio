// Glot extension manifests (Glot Extension API 1.0, draft 0.1: tradeglot/glot-extension-api
// spec §2–3), in their parsed form as the registry index serves them. `checkManifest` repeats the
// registry's cross checks so the Studio never runs a manifest that asks for more than it uses.
export interface Contribution {
  id: string;
  title: string;
}

export interface Manifest {
  extension: {
    id: string;
    name: string;
    version: string;
    publisher: string;
    description: string;
    license: string;
    api: string;
    main?: string;
    homepage?: string;
  };
  permissions?: {
    chart?: { overlay?: boolean };
    data?: { read?: ("candles" | "series" | "report")[] };
    editor?: { read?: boolean; propose?: boolean };
    network?: string[];
  };
  contributes: {
    panels?: (Contribution & { location: "side" | "bottom" })[];
    commands?: (Contribution & { keybinding?: string })[];
    chartOverlays?: Contribution[];
    reportSections?: Contribution[];
    themes?: (Contribution & { kind: "dark" | "light"; path: string })[];
  };
}

export type ContributionKind = "panels" | "commands" | "chartOverlays" | "reportSections";

const ID = /^[a-z0-9][a-z0-9-]{1,38}\.[a-z0-9][a-z0-9-]{1,63}$/;
const HOST = /^(?!-)[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/;
/** The API versions this Studio runs. */
export const SUPPORTED_API = /^\^1\.0$/;

/** Problems with a manifest; empty when the Studio can run it. */
export function checkManifest(m: Manifest): string[] {
  const errors: string[] = [];
  const e = m?.extension;
  if (!e || !ID.test(e.id)) return ["the extension id is missing or malformed"];
  if (!e.id.startsWith(`${e.publisher}.`)) errors.push("the id must start with the publisher");
  if (!SUPPORTED_API.test(e.api ?? "")) errors.push(`this Studio runs API ^1.0, not ${e.api}`);
  const c = m.contributes ?? {};
  if (c.chartOverlays?.length && !m.permissions?.chart?.overlay)
    errors.push("chart overlays need the chart.overlay permission");
  const code = (["panels", "commands", "chartOverlays", "reportSections"] as const).some(
    (k) => (c[k]?.length ?? 0) > 0,
  );
  if (code && !e.main) errors.push("code contributions need `main`");
  if (!code && e.main) errors.push("`main` is set but nothing needs code");
  for (const host of m.permissions?.network ?? [])
    if (!HOST.test(host)) errors.push(`network host ${host} is not an exact host name`);
  const seen = new Set<string>();
  for (const items of Object.values(c))
    for (const item of (items ?? []) as Contribution[]) {
      if (seen.has(item.id)) errors.push(`contribution id ${item.id} is used twice`);
      seen.add(item.id);
    }
  return errors;
}

/** Permission keys for the consent screen, in a fixed order (i18n `ext.perm.<key>`). */
export type PermissionKey = "chart" | "data" | "editorRead" | "editorPropose" | "network";

export function permissionList(m: Manifest): { key: PermissionKey; detail?: string }[] {
  const p = m.permissions ?? {};
  const out: { key: PermissionKey; detail?: string }[] = [];
  if (p.chart?.overlay) out.push({ key: "chart" });
  if (p.data?.read?.length) out.push({ key: "data", detail: p.data.read.join(", ") });
  if (p.editor?.read) out.push({ key: "editorRead" });
  if (p.editor?.propose) out.push({ key: "editorPropose" });
  if (p.network?.length) out.push({ key: "network", detail: p.network.join(", ") });
  return out;
}

/** Permissions the newer manifest has that the installed one did not (asks for consent again). */
export function addedPermissions(before: Manifest, after: Manifest): string[] {
  const had = new Set(permissionList(before).map((p) => `${p.key}:${p.detail ?? ""}`));
  return permissionList(after)
    .filter((p) => !had.has(`${p.key}:${p.detail ?? ""}`))
    .map((p) => p.key);
}
