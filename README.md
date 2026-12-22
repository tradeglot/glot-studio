# Glot Studio

The web IDE for the Glot trading language: write indicators and strategies, see diagnostics as you type, backtest, chart and debug bar by bar, all in the browser. Glot Studio is in development (Phase 1, web only).

The Studio is an open shell. The Glot engine (compiler, VM, backtest, debugger) is closed and runs in the browser as WebAssembly in a Web Worker; the two talk only through the open Glot Engine Protocol.

## Build and run on your machine

You need Node.js 22 or later and pnpm 10 (`corepack enable` installs it).

```bash
git clone https://github.com/tradeglot/glot-studio.git
cd glot-studio
pnpm install
node scripts/fetch-engine.mjs   # downloads the Glot engine after you accept its license
pnpm dev                        # open http://localhost:5173/
```

The engine is closed software under its own [engine license](engine/ENGINE-LICENSE.md) and is not part of this repository. `scripts/fetch-engine.mjs` downloads the version pinned in [`engine/engine.lock.json`](engine/engine.lock.json) and refuses a file whose SHA-256 does not match. Without it the Studio still runs on the mock engine: `http://localhost:5173/?engine=mock`.

For a production build, `pnpm build` writes a static site to `apps/web/dist/`; serve that folder with any web server. Converting Pine Script or MQL code uses the TradeGlot conversion service, so it needs a network connection.

### AI on your own computer

The AI assistant (header button) works with any OpenAI-compatible server on your machine, such as Ollama, LM Studio, vLLM or a llama.cpp server: choose "AI on your computer" and enter its address (Ollama: `http://localhost:11434/v1`, and allow the Studio with `OLLAMA_ORIGINS=http://localhost:5173`). Messages go only to that address. It can also use your own Anthropic, OpenAI, Gemini or DeepSeek key, stored encrypted in the browser.

The assistant's edits always arrive as a diff you accept or reject per hunk; it has no tools to trade, publish or read accounts. `?ai=mock` runs a scripted provider for tests.

Import Pine sends `convert/pine` to the TradeGlot conversion service (the converter never runs in the browser). With a `glot` command line tool you can stand in for it locally: `pnpm build`, then `python3 scripts/serve-local.py --root apps/web/dist --glot path/to/glot`.

## Check

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm e2e
```

Trading involves risk. TradeGlot is a technology provider, not a broker; Glot Studio does not place real-money orders.

TradeGlot, Glot Studio and their logos are trademarks; see [TRADEMARKS.md](TRADEMARKS.md). Code license: [Apache 2.0](LICENSE).
