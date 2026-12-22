import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EngineClient,
  EngineError,
  ErrorCode,
  InProcessTransport,
  createWasmEngine,
  type RpcMessage,
} from "../src";

function fakeEngine(onRequest: (m: { id?: number; method: string; params?: any }) => unknown) {
  return {
    handle(msg: RpcMessage): RpcMessage | null {
      const m = msg as { id?: number; method: string; params?: any };
      const result = onRequest(m);
      if (m.id === undefined) return null;
      if (result instanceof Error) {
        return { jsonrpc: "2.0", id: m.id, error: { code: -33005, message: result.message } };
      }
      return { jsonrpc: "2.0", id: m.id, result };
    },
  };
}

describe("EngineClient", () => {
  it("runs the lifecycle and sends caller in _meta", async () => {
    const seen: any[] = [];
    const client = new EngineClient(
      new InProcessTransport(
        fakeEngine((m) => {
          seen.push(m);
          return m.method === "engine/initialize"
            ? { protocolVersion: "1.0", engineVersion: "9.9.9", capabilities: {} }
            : null;
        }),
      ),
    );
    const info = await client.start({ name: "test", version: "0" });
    expect(info.engineVersion).toBe("9.9.9");
    await Promise.resolve();
    await Promise.resolve();
    expect(seen.map((m) => m.method)).toEqual(["engine/initialize", "engine/initialized"]);
    expect(seen[0].params._meta.caller).toBe("user");
    expect(seen[0].params.protocolVersions).toEqual(["1.0"]);
  });

  it("turns error responses into EngineError with the code", async () => {
    const client = new EngineClient(
      new InProcessTransport(fakeEngine(() => new Error("call workspace/open first"))),
    );
    const e = await client.check(["a.glot"]).catch((x) => x);
    expect(e).toBeInstanceOf(EngineError);
    expect(e.code).toBe(ErrorCode.WorkspaceNotOpen);
  });

  it("unwraps lsp/message replies", async () => {
    const client = new EngineClient(
      new InProcessTransport(fakeEngine(() => ({ messages: [{ id: 1, result: 2 }] }))),
    );
    expect(await client.lsp({ jsonrpc: "2.0", id: 1, method: "initialize" })).toEqual([
      { id: 1, result: 2 },
    ]);
  });
});

// Runs only when the closed engine has been built: GLOT_ENGINE_WASM=path/to/glot_wasm.wasm
const wasm = process.env.GLOT_ENGINE_WASM;
describe.skipIf(!wasm || !existsSync(wasm))("real WASM engine", () => {
  it("initializes and reports a syntax error with GLT-E0001", async () => {
    const engine = await createWasmEngine(readFileSync(wasm!));
    const client = new EngineClient(new InProcessTransport(engine));
    await client.start({ name: "test", version: "0" });
    await client.openWorkspace("mem://t");
    await client.filesChanged([{ path: "a.glot", content: 'glot 0.3\nindicator "x"\nlet = 1\n' }]);
    const r = await client.check(["a.glot"]);
    expect(r.diagnostics[0]?.code).toBe("GLT-E0001");
  });
});
