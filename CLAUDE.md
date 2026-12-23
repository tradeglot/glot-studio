# glot-studio: rules for AI agents and developers

Open shell of Glot Studio (Apache 2.0): the web IDE, web first, later wrapped as a desktop app.
Public contracts it follows: the Glot Engine Protocol (`tradeglot/glot-engine-protocol`), the glot-report format (`tradeglot/glot-report-schema`) and the language (`tradeglot/glot-spec`); link to sections there, never copy them here.

## Commands

| Task                                     | Command                                                                                             |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Check before reporting done              | `just check` (format, lint, typecheck, tests of changed packages, architecture and contract checks) |
| Run the Studio                           | `pnpm dev` (needs the engine, below) or open `http://localhost:5173/?engine=mock`                   |
| Build the real engine for local use      | `scripts/build-engine.sh path/to/engine-source` (maintainers only; output is git-ignored)           |
| Download the pinned engine               | `node scripts/fetch-engine.mjs` (license prompt; pin and SHA-256 in `engine/engine.lock.json`)      |
| Test one package or case                 | `pnpm --filter @glot-studio/glot-language test`, add `-t "toMarker"` for one case                   |
| End-to-end, mock engine (CI)             | `pnpm e2e`; browser extension: `pnpm --filter @glot-studio/extension e2e`                           |
| AI drawer without a key                  | open `http://localhost:5173/?engine=mock&ai=mock` (scripted provider)                               |
| End-to-end, real engine                  | `E2E_ENGINE=wasm pnpm e2e`                                                                          |
| Serve a build with local Pine conversion | `python3 scripts/serve-local.py --root apps/web/dist --glot path/to/glot`                           |
| Regenerate Monaco feature list           | `node scripts/gen-monaco-features.mjs` (after upgrading monaco-editor)                              |
| Public beta (Cloudflare)                 | `deploy/preview/README.md` (Workers Builds; engine and converter come from TradeGlot's service)     |
| G4 budgets after a build                 | `node scripts/check-budgets.mjs apps/web/dist` (initial JS ≤ 1.5 MB gzip, engine WASM ≤ 8 MB gzip)  |
| G4 checks only                           | `cd apps/web && npx playwright test e2e/visual.spec.ts e2e/a11y.spec.ts e2e/perf.spec.ts`           |
| Desktop app: test, run                   | `cd apps/desktop && cargo test --locked`; `pnpm --filter @glot-studio/desktop dev`                  |
| Rebuild the extension registry           | `node scripts/build-extensions.mjs` (after changing `extensions/`; CI runs `--check`)               |
| Brand copy check                         | `python3 ../tradeglot/scripts/brand_check.py apps packages`                                         |

## Module map

| Package                  | Responsibility                                                                                                                                            | May depend on                                            |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `packages/engine-client` | Engine Protocol 1.0 client, postMessage transport, WASM host and worker                                                                                   | none                                                     |
| `packages/engine-mock`   | Mock engine (G1 shapes) for tests and `?engine=mock`                                                                                                      | engine-client                                            |
| `packages/chart`         | Canvas chart (candles, plot lines, trade marks, attribution on by default); stand-in until glot-charts exists                                             | none                                                     |
| `packages/data-feed`     | Read-only market-data adapters (Binance, Kraken, TradeGlot reference), `LiveFeed`                                                                         | none                                                     |
| `packages/paper`         | Paper trading account: one risk gate for every order draft, fills on quotes, append-only journal; no venue or broker calls                                | none                                                     |
| `packages/glot-language` | Monaco language, themes, LSP bridge over `lsp/message`                                                                                                    | monaco-editor (peer)                                     |
| `packages/run`           | Records an indicator run over `debug/dap` and turns it into chart series and objects                                                                      | chart, engine-client (tests use engine-mock)             |
| `vendor/extension-api`   | `@tradeglotnpm/extension-api`: Extension API types, limits and package checks; built copy, never edit (run its repository's `scripts/export-package.mjs`) | none                                                     |
| `apps/web`               | The Studio web app: layout, explorer, editor, panels                                                                                                      | all packages                                             |
| `apps/extension`         | TradeGlot Lens, the Chrome side panel beside trading sites: chart, indicators, position size, alerts                                                      | chart, data-feed, engine-client, engine-mock, paper, run |
| `apps/desktop`           | Desktop app (Tauri 2, Rust): window around the hosted Studio, project files on disk, browser sign-in, notifications                                       | none                                                     |

Dependencies go one way; a package never imports `apps/web` or `apps/extension`, and the apps never import each other (`apps/extension` reads only the shared `tokens.css`).

## Read only what the task needs

- Ask the code graph before opening files: `python3 scripts/code_graph.py` (units and deps), `unit engine-client` (purpose, public API, users), `files NAME`, `where SYMBOL`, `users NAME|FILE` (impact of a change), `refs TGS-7`. Then read only the file it points to; to use a package, its public API is enough.
- Do not read: `pnpm-lock.yaml`, `**/generated/**`, `**/dist/**`, `node_modules/`. Grep them if needed.
- Contracts first: the Engine Protocol 1.0 spec in `tradeglot/glot-engine-protocol`, the report spec in `tradeglot/glot-report-schema`.

## Rules

- The engine is closed: this repository never contains engine code or binaries (`node scripts/fetch-engine.mjs` downloads the pinned build after its license); it talks to the engine only through the Engine Protocol.
- Public repository: no partner names, internal paths, decision numbers or plan details (`python3 scripts/check_public.py`). The AI analytics partner's id and name come from `/api/config` (`apps/web/src/partner.ts`); write `{partner}` in UI strings.
- Brand: `tradeglot/skills/tradeglot-brand/SKILL.md`. Colors only through `--tg-*` tokens (`apps/web/src/styles/tokens.css` is a copy of `brand/tokens.css`); gold only for real money, teal only for paper; errors and warnings in sell orange.
- Real money only where the per-country switch is on, always with a gold label and a confirmation step; AI changes always show as a diff with Accept / Reject; AI never places orders; the AI panel calls glot-mcp tools and read-only tools of MCP servers the user adds (`apps/web/src/ai/mcp-tools.ts` refuses anything that could trade, move money, deploy or change accounts).
- UI strings: English source in `apps/web/src/i18n/en.ts`, Vietnamese in `vi.ts`; same keys.
- Files under 400 lines (CI warns above 800); functions under ~80 lines.
- Update a `CLAUDE.md` in the same pull request that makes it stale.
- Documentation, comments and commit messages in US English.
