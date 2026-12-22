// Engine Web Worker: the Engine Protocol postMessage binding (contract §2).
// First message: { wasmUrl }. Then envelopes { msg, frames } in and out.
// Start-up result is reported as { status: "ready" } or { status: "fatal", reason }.
/// <reference lib="webworker" />
import type { Envelope } from "./protocol";
import type { EngineHandle, WorkerStatus } from "./transport";
import { createWasmEngine } from "./wasm-host";

declare const self: DedicatedWorkerGlobalScope;

let engine: EngineHandle | null = null;
const queue: Envelope[] = [];

self.onmessage = async (event: MessageEvent<Envelope | { wasmUrl: string }>) => {
  const data = event.data;
  if ("wasmUrl" in data) {
    try {
      const res = await fetch(data.wasmUrl);
      if (!res.ok) throw new Error(`engine file not found (${res.status} ${data.wasmUrl})`);
      engine = await createWasmEngine(await res.arrayBuffer());
      status({ status: "ready" });
      for (const m of queue.splice(0)) reply(engine, m);
    } catch (e) {
      status({ status: "fatal", reason: e instanceof Error ? e.message : String(e) });
    }
    return;
  }
  if (engine) reply(engine, data);
  else queue.push(data);
};

function status(s: WorkerStatus): void {
  self.postMessage(s);
}

function reply(e: EngineHandle, data: Envelope): void {
  const out = e.handle(data.msg);
  if (out !== null) self.postMessage({ msg: out, frames: {} } satisfies Envelope);
}
