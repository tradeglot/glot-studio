# @glot-studio/glot-language

Glot in Monaco: syntax colors, themes and the bridge to glot-lsp over the engine's `lsp/message` envelope.

- Public entry: `src/index.ts` (`registerGlot`, `LspBridge`, theme names, conversions)
- `monarch.ts`: tokens and keywords from the grammar in `tradeglot/glot-spec` (grammar 0.3)
- `theme.ts` + `tokens.ts`: brand skill §4.6 code theme; `tokens.ts` is the only file with literal colors (Monaco needs them)
- `lsp-bridge.ts`: full-text sync, diagnostics to markers (keeps `GLT-` codes), completion, hover
- `lsp-edit.ts`: go to definition (F12), references, rename (F2, with `prepareRename`), document formatting and quick fixes, each one LSP request; `EditingText` carries the UI string for a refused rename
- `convert.ts`: pure LSP <-> Monaco conversions (tested in Node)
- Test: `pnpm --filter @glot-studio/glot-language test`
- Depends on: monaco-editor (peer, types only at runtime boundaries). Used by: apps/web.
