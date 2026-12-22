// Transports carry Engine Protocol envelopes. The Studio uses WorkerTransport (postMessage
// binding, contract §2); tests use InProcessTransport over any `handle` function.
import type { Envelope, RpcMessage } from "./protocol";

export interface Transport {
  send(msg: RpcMessage): void;
  onMessage(listener: (msg: RpcMessage) => void): void;
  /** Called once if the engine cannot start (for example the WASM file is missing). */
  onFatal(listener: (reason: string) => void): void;
  close(): void;
}

/** A synchronous engine: one JSON-RPC message in, the reply (or null for a notification) out. */
export interface EngineHandle {
  handle(msg: RpcMessage): RpcMessage | null;
}

export class InProcessTransport implements Transport {
  private listeners: ((msg: RpcMessage) => void)[] = [];
  constructor(private readonly engine: EngineHandle) {}
  send(msg: RpcMessage): void {
    // Answer on a microtask so callers see the same ordering as a worker.
    queueMicrotask(() => {
      const out = this.engine.handle(structuredClone(msg));
      if (out) for (const l of this.listeners) l(out);
    });
  }
  onMessage(listener: (msg: RpcMessage) => void): void {
    this.listeners.push(listener);
  }
  onFatal(): void {}
  close(): void {
    this.listeners = [];
  }
}

/** Worker messages that are not envelopes: the worker's start-up report. */
export type WorkerStatus = { status: "ready" } | { status: "fatal"; reason: string };

export class WorkerTransport implements Transport {
  private listeners: ((msg: RpcMessage) => void)[] = [];
  private fatal: ((reason: string) => void)[] = [];

  constructor(private readonly worker: Worker) {
    worker.onmessage = (event: MessageEvent<Envelope | WorkerStatus>) => {
      const data = event.data;
      if ("status" in data) {
        if (data.status === "fatal") for (const f of this.fatal) f(data.reason);
        return;
      }
      for (const l of this.listeners) l(data.msg);
    };
    worker.onerror = (event) => {
      for (const f of this.fatal) f(event.message || "engine worker failed");
    };
  }
  send(msg: RpcMessage): void {
    const envelope: Envelope = { msg, frames: {} };
    this.worker.postMessage(envelope);
  }
  onMessage(listener: (msg: RpcMessage) => void): void {
    this.listeners.push(listener);
  }
  onFatal(listener: (reason: string) => void): void {
    this.fatal.push(listener);
  }
  close(): void {
    this.worker.terminate();
  }
}
