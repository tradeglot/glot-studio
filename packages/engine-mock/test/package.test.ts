import { canonical } from "@glot-studio/engine-client";
import { describe, expect, it } from "vitest";
import { mockPack, sha256Hex } from "../src/package";

const webSha = async (data: Uint8Array) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", data as BufferSource))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

describe("mock package/pack", () => {
  it("hashes like WebCrypto's SHA-256 at every padding boundary", async () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 1000]) {
      const data = new Uint8Array(n).map((_, i) => (i * 31) & 0xff);
      expect(sha256Hex(data)).toBe(await webSha(data));
    }
  });

  it("builds a manifest whose hash covers the canonical JSON", async () => {
    const src = 'glot 0.3\n\nstrategy "x"\n\ninput fast = 3\n';
    const r = mockPack({ entry: "src/x.glot", name: "me/x", version: "1.0.0" }, src);
    expect(r.manifest.kind).toBe("strategy");
    expect(r.manifest.inputs[0]).toEqual({ name: "fast", type: "int", default: 3 });
    const want = await webSha(new TextEncoder().encode(canonical(r.manifest)));
    expect(r.packageHash).toBe(`sha256:${want}`);
    expect(() => mockPack({ entry: "src/x.glot", name: "X", version: "1.0.0" }, src)).toThrow();
  });
});
