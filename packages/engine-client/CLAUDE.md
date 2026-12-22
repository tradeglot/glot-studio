# @glot-studio/engine-client

Engine Protocol 1.0 client (contract: Engine Protocol 1.0 in `tradeglot/glot-engine-protocol`).

- Public entry: `src/index.ts` (`EngineClient`, `WorkerTransport`, `InProcessTransport`, `createWasmEngine`, protocol types); worker entry `src/worker.ts` (`./worker` export)
- `client.ts`: ids, lifecycle (§3), `_meta.caller` on every request (§6), errors as `EngineError` (§7), helpers per method
- `analysis.ts`: types of `backtest/optimize`, `walkForward`, `monteCarlo`, `repaintCheck`; `EngineClient` has one helper each, plus `profile` (`profile/run`, `ProfileResult`); `testing.ts`: `test/list` and `test/run` results (`testList`, `testRun`); `package.ts`: `package/pack` (`pack`, `PackResult`, `GlotpkgManifest`) and `canonical` (RFC 8785 JSON for the package hash)
- `wasm-host.ts`: the engine's C ABI (`glot_alloc`, `glot_free`, `glot_handle`); the only code that knows the WASM module
- `convert.ts`: `HttpConvertService`, `convert/*` as one JSON-RPC request per HTTPS POST to the conversion service (the converter is never in the WASM engine), and `convert/export` (`export.ts`: Glot to Pine v6, MQL5 or MQL4 with a report)
- Shapes marked G1 follow the current engine until the contract schema settles
- Test: `pnpm --filter @glot-studio/engine-client test`; with `GLOT_ENGINE_WASM=path/to/glot_wasm.wasm` it also runs against the real engine
- Depends on: nothing. Used by: engine-mock, packages/run, apps/web, apps/extension.
