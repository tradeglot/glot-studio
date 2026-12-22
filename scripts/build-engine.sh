#!/usr/bin/env bash
# Builds the closed Glot engine as WebAssembly, for maintainers with its source, and copies it to
# apps/web/public/engine/ for local development. The file is git-ignored: this public
# repository never contains engine code or binaries.
# Everyone else downloads the pinned build: node scripts/fetch-engine.mjs
# Usage: scripts/build-engine.sh path/to/engine-source
set -euo pipefail
core="${1:?usage: scripts/build-engine.sh path/to/engine-source}"
here="$(cd "$(dirname "$0")/.." && pwd)"
if [ ! -f "$core/Cargo.toml" ]; then
  echo "engine source not found at $core" >&2
  exit 1
fi
rustup target add wasm32-unknown-unknown >/dev/null
(cd "$core" && cargo build -q -p glot-wasm --release --target wasm32-unknown-unknown)
mkdir -p "$here/apps/web/public/engine"
cp "$core/target/wasm32-unknown-unknown/release/glot_wasm.wasm" "$here/apps/web/public/engine/"
echo "engine copied to apps/web/public/engine/glot_wasm.wasm"
