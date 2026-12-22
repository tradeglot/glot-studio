// The Glot engine inside the background worker (the panel runs its own in a Web Worker).
import { EngineClient, InProcessTransport, createWasmEngine } from "@glot-studio/engine-client";
import { createMockEngine } from "@glot-studio/engine-mock";

export const ENGINE_FILE = "engine/glot_wasm.wasm";

export async function backgroundEngine(): Promise<EngineClient> {
  if (__LENS_MOCK__) return new EngineClient(new InProcessTransport(createMockEngine()), "user");
  const file = await fetch(chrome.runtime.getURL(ENGINE_FILE));
  const engine = await createWasmEngine(await file.arrayBuffer());
  return new EngineClient(new InProcessTransport(engine), "user");
}
