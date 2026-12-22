// Worker with the mock engine, same envelope as the real engine worker (contract §2).
/// <reference lib="webworker" />
import type { Envelope } from "@glot-studio/engine-client";
import { createMockEngine } from "./engine";

declare const self: DedicatedWorkerGlobalScope;
const engine = createMockEngine();

self.onmessage = (event: MessageEvent<Envelope | { wasmUrl: string }>) => {
  const data = event.data;
  if ("wasmUrl" in data) {
    self.postMessage({ status: "ready" });
    return;
  }
  const out = engine.handle(data.msg);
  if (out !== null) self.postMessage({ msg: out, frames: {} } satisfies Envelope);
};
