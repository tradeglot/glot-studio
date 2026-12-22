// `package/pack`: a G1 source package's manifest and entries.
// The front end writes the ZIP and the developer signature.

export interface PackParams {
  entry: string;
  /** `owner/name`, lower case. */
  name: string;
  /** Semantic version. */
  version: string;
  license?: string;
  runTests?: boolean;
}

export interface GlotpkgEntry {
  path: string;
  sha256: string;
  size: number;
}

export interface GlotpkgManifest {
  format: "glotpkg/1";
  name: string;
  version: string;
  kind: string;
  glot: string;
  compiler: { version: string; bytecodeVersion: number; tzdata: string; currencyTable: string };
  entry: string;
  declaration: Record<string, string | boolean>;
  inputs: { name: string; type: string; default: string | number | boolean }[];
  entries: GlotpkgEntry[];
  tests: { count: number };
  license: string;
  encryption: "none";
  [key: string]: unknown;
}

export interface PackResult {
  manifest: GlotpkgManifest;
  packageHash: string;
  entries: { path: string; content: string }[];
}

/** RFC 8785 for JSON values: sorted keys, ECMAScript numbers (what JSON.stringify prints). */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const keys = Object.keys(o).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}
