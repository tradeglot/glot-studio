#!/usr/bin/env bash
# Builds the Studio for the preview Worker (run from the repository root, as Workers Builds does).
set -euo pipefail
cd "$(dirname "$0")/../.."
corepack enable >/dev/null 2>&1 || npm install -g pnpm@10.12.1
pnpm install --frozen-lockfile
pnpm --filter @glot-studio/web build
cp deploy/preview/_headers apps/web/dist/_headers
echo "built apps/web/dist"
