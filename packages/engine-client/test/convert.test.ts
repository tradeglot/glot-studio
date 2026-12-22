import { describe, expect, it } from "vitest";
import { EngineError, ErrorCode, HttpConvertService } from "../src";

const result = {
  glot: "glot 0.3\n",
  reportId: "conv-pine-1",
  summary: { converted: 1, warnings: 0, notConverted: 0, compatUsed: [], aiAssistedLines: 0 },
};

describe("HttpConvertService", () => {
  it("posts one JSON-RPC request and returns the result", async () => {
    let sent: any = null;
    const svc = new HttpConvertService("/api/engine", async (_url, init) => {
      sent = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: sent.id, result }));
    });
    const r = await svc.convert("pine", { source: "//@version=5" });
    expect(sent.method).toBe("convert/pine");
    expect(sent.params).toEqual({ source: "//@version=5" });
    expect(r.reportId).toBe("conv-pine-1");
  });

  it("exports through the same endpoint as convert/export", async () => {
    let sent: any = null;
    const reply = { target: "mql5", code: "//", exportId: "x", summary: {}, items: [] };
    const svc = new HttpConvertService("/api/engine", async (_url, init) => {
      sent = JSON.parse(String(init.body));
      return Response.json({ jsonrpc: "2.0", id: sent.id, result: reply });
    });
    const r = await svc.export({ source: "glot 1.0", target: "mql5" });
    expect(sent.method).toBe("convert/export");
    expect(sent.params).toEqual({ source: "glot 1.0", target: "mql5" });
    expect(r).toEqual(reply);
  });

  it("turns an RPC error into an EngineError with its GLT code", async () => {
    const svc = new HttpConvertService("/x", async () =>
      Response.json({ error: { code: -32602, message: "bad", data: { glt: "GLT-E9001" } } }),
    );
    await expect(svc.convert("pine", { source: "" })).rejects.toMatchObject({
      code: -32602,
      glt: "GLT-E9001",
    });
  });

  it("reports an unreachable service as NotSupportedHere", async () => {
    const svc = new HttpConvertService("/x", async () => {
      throw new TypeError("Failed to fetch");
    });
    const e = await svc.convert("pine", { source: "" }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(EngineError);
    expect((e as EngineError).code).toBe(ErrorCode.NotSupportedHere);
  });
});
