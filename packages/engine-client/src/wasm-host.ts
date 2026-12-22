// Hosts the Glot engine WASM engine through its C ABI: `glot_alloc(len)`, `glot_free(ptr, len)`,
// `glot_handle(ptr, len, now_ms) -> u64` (high 32 bits pointer, low 32 bits length, 0 = no reply).
// The engine module imports nothing and is deterministic (spec §12); the clock only fills
// `generatedBy.at` in reports.
import type { RpcMessage } from "./protocol";
import type { EngineHandle } from "./transport";

interface EngineExports {
  memory: WebAssembly.Memory;
  glot_alloc(len: number): number;
  glot_free(ptr: number, len: number): void;
  glot_handle(ptr: number, len: number, nowMs: bigint | number): bigint;
}

export async function createWasmEngine(bytes: BufferSource): Promise<EngineHandle> {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const x = instance.exports as unknown as EngineExports;
  for (const name of ["glot_alloc", "glot_free", "glot_handle"] as const) {
    if (typeof x[name] !== "function") throw new Error(`engine module lacks ${name}`);
  }
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function handle(msg: RpcMessage): RpcMessage | null {
    const req = enc.encode(JSON.stringify(msg));
    const ptr = x.glot_alloc(req.length);
    new Uint8Array(x.memory.buffer, ptr, req.length).set(req);
    const packed = BigInt(x.glot_handle(ptr, req.length, Date.now()));
    x.glot_free(ptr, req.length);
    if (packed === 0n) return null;
    const outPtr = Number(packed >> 32n);
    const outLen = Number(packed & 0xffffffffn);
    const text = dec.decode(new Uint8Array(x.memory.buffer, outPtr, outLen));
    x.glot_free(outPtr, outLen);
    return JSON.parse(text) as RpcMessage;
  }

  return { handle };
}
