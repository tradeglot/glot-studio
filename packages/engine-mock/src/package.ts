// Mock `package/pack`: the same manifest shape as the engine's G1 source packages, from a few
// header and `input` lines (not the real parser). Hashes are real SHA-256 so the Studio's
// checks run in CI.
import { canonical, type PackParams, type PackResult } from "@glot-studio/engine-client";
import { mockTestList, mockTestRun } from "./testing";

export function mockPack(p: PackParams, source: string): PackResult {
  if (!/^[a-z0-9][a-z0-9-]{1,38}\/[a-z0-9][a-z0-9_-]{0,63}$/.test(p.name)) {
    throw { code: -32602, message: "missing or invalid `name`" };
  }
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?$/.test(p.version)) {
    throw { code: -32602, message: "missing or invalid `version`" };
  }
  const kind = /^(indicator|strategy|expert|library)\b/m.exec(source)?.[1];
  if (!kind) throw { code: -32602, message: `${p.entry} declares no program` };
  const entries = [{ path: `source/${p.entry}`, content: source }];
  const tests = mockTestList(p.entry, source).tests;
  if (tests.length > 0 && p.runTests !== false) {
    const r = mockTestRun(p.entry, source);
    const results = { count: r.tests.length, passed: r.passed, failed: r.failed };
    entries.push({ path: "tests/results.json", content: JSON.stringify(results) });
  }
  const inputs = [...source.matchAll(/^input\s+(\w+)\s*=\s*(-?\d+(?:\.\d+)?)/gm)].map((m) => ({
    name: m[1]!,
    type: m[2]!.includes(".") ? "float" : "int",
    default: Number(m[2]),
  }));
  const manifest = {
    format: "glotpkg/1" as const,
    name: p.name,
    version: p.version,
    kind,
    glot: /^glot\s+(\S+)/m.exec(source)?.[1] ?? "0.3",
    compiler: { version: "0.0.0-mock", bytecodeVersion: 0, tzdata: "none", currencyTable: "none" },
    entry: p.entry,
    declaration: {},
    inputs,
    requires: {},
    dependencies: [],
    models: [],
    entries: entries.map((e) => {
      const bytes = new TextEncoder().encode(e.content);
      return { path: e.path, sha256: `sha256:${sha256Hex(bytes)}`, size: bytes.length };
    }),
    tests: { count: tests.length },
    license: p.license ?? "LicenseRef-AllRightsReserved",
    encryption: "none" as const,
  };
  const hash = sha256Hex(new TextEncoder().encode(canonical(manifest)));
  return { manifest, packageHash: `sha256:${hash}`, entries };
}

const K = Uint32Array.from(
  "428a2f98 71374491 b5c0fbcf e9b5dba5 3956c25b 59f111f1 923f82a4 ab1c5ed5 d807aa98 12835b01 243185be 550c7dc3 72be5d74 80deb1fe 9bdc06a7 c19bf174 e49b69c1 efbe4786 0fc19dc6 240ca1cc 2de92c6f 4a7484aa 5cb0a9dc 76f988da 983e5152 a831c66d b00327c8 bf597fc7 c6e00bf3 d5a79147 06ca6351 14292967 27b70a85 2e1b2138 4d2c6dfc 53380d13 650a7354 766a0abb 81c2c92e 92722c85 a2bfe8a1 a81a664b c24b8b70 c76c51a3 d192e819 d6990624 f40e3585 106aa070 19a4c116 1e376c08 2748774c 34b0bcb5 391c0cb3 4ed8aa4a 5b9cca4f 682e6ff3 748f82ee 78a5636f 84c87814 8cc70208 90befffa a4506ceb bef9a3f7 c67178f2"
    .split(" ")
    .map((x) => parseInt(x, 16)),
);

/** Synchronous SHA-256 (the mock's dispatch is synchronous; WebCrypto is not). */
export function sha256Hex(data: Uint8Array): string {
  const len = data.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(data);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 4, len * 8);
  view.setUint32(padded.length - 8, Math.floor(len / 0x20000000));
  const h = Uint32Array.from([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15]!;
      const b = w[i - 2]!;
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h as unknown as number[];
    for (let i = 0; i < 64; i++) {
      const t1 =
        (hh! +
          (rotr(e!, 6) ^ rotr(e!, 11) ^ rotr(e!, 25)) +
          ((e! & f!) ^ (~e! & g!)) +
          K[i]! +
          w[i]!) >>>
        0;
      const t2 =
        ((rotr(a!, 2) ^ rotr(a!, 13) ^ rotr(a!, 22)) + ((a! & b!) ^ (a! & c!) ^ (b! & c!))) >>> 0;
      [hh, g, f, e, d, c, b, a] = [g, f, e, (d! + t1) >>> 0, c, b, a, (t1 + t2) >>> 0];
    }
    [a, b, c, d, e, f, g, hh].forEach((x, i) => (h[i] = (h[i]! + x!) >>> 0));
  }
  return [...h].map((x) => x.toString(16).padStart(8, "0")).join("");
}
