# @glot-studio/engine-mock

Mock Glot engine for tests and for running the Studio without the closed WASM engine (`?engine=mock`, CI end-to-end).

- Public entry: `src/index.ts` (`createMockEngine` returns an `EngineHandle`); worker entry `src/worker.ts`
- `engine.ts`: G1 method shapes of the engine (lifecycle, workspace, `compile/check`, `lsp/message`, `data/import`, `backtest/run`, the analyses `backtest/optimize`, `walkForward`, `monteCarlo`, `repaintCheck` in `analysis.ts`, `test/list`, `test/run` and `profile/run` (steps from line lengths) in `testing.ts` (a body with `expect(false` fails, `fail_now(` errors), `package/pack` in `package.ts` (manifest from header and `input` lines, real SHA-256 in a synchronous `sha256Hex`), `debug/dap`)
- `debug.ts`: launch (lists plot kinds including an `alert`, and sample `drawings` from `drawings.ts`: a box, a dashed line, a label and a table), inspectAtBar (values and `plotColors`), stepping over the data file (plots close, a 10-bar average, a cross-up mark and a fill between them)
- `backtest.ts`: toy moving-average cross returned as a glot-report 1.0 document; numbers are not the engine's
- `convert.ts`: `MockConvertService`, maps a few Pine line shapes, and for MQL5/MQL4 the description and `input`/`extern` lines (not the real converter); `export.ts`: `mockExport`, a stand-in for `convert/export`
- `lsp.ts`: mock glot-lsp (didOpen/didChange diagnostics, completion, hover; word-based definition, references, rename, trailing-space formatting, the missing `glot 0.3` quick fix); `syntax.ts`: a few fake syntax rules, not the Glot grammar
- When the real engine gains a method the Studio uses, add the same shape here so CI covers the UI
- Test: `pnpm --filter @glot-studio/engine-mock test`
- Depends on: engine-client. Used by: apps/web, apps/extension, tests of packages/run.
