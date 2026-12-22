// Starts the engine worker. Real engine: the Glot engine WASM module served at ENGINE_URL
// (built locally with scripts/build-engine.sh; the official build ships it). `?engine=mock`
// or VITE_ENGINE=mock uses the mock engine, which is how CI runs the end-to-end tests.
import { EngineClient, WorkerTransport } from "@glot-studio/engine-client";

export const ENGINE_URL = import.meta.env.VITE_ENGINE_URL ?? "/engine/glot_wasm.wasm";

export interface StartedEngine {
  client: EngineClient;
  version: string;
  mock: boolean;
}

export function engineMode(): "wasm" | "mock" {
  const q = new URLSearchParams(location.search).get("engine");
  if (q === "mock" || q === "wasm") return q;
  return import.meta.env.VITE_ENGINE === "mock" ? "mock" : "wasm";
}

export async function startEngine(): Promise<StartedEngine> {
  const mock = engineMode() === "mock";
  const { default: EngineWorker } = mock
    ? await import("@glot-studio/engine-mock/worker?worker")
    : await import("@glot-studio/engine-client/worker?worker");
  const worker = new EngineWorker();
  const transport = new WorkerTransport(worker);
  const client = new EngineClient(transport, "user");
  const fatal = new Promise<never>((_, reject) =>
    transport.onFatal((reason) => reject(new Error(reason))),
  );
  worker.postMessage({ wasmUrl: new URL(ENGINE_URL, location.href).href });
  const info = await Promise.race([
    client.start({ name: "glot-studio-web", version: __STUDIO_VERSION__ }),
    fatal,
  ]);
  return { client, version: info.engineVersion, mock };
}
