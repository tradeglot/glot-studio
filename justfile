# One command an agent runs before reporting done. Other base: just BASE=origin/dev check
set shell := ["bash", "-euo", "pipefail", "-c"]

BASE := env_var_or_default("BASE", "origin/main")

check: fmt lint typecheck test-changed hygiene

fmt:
    @pnpm -s prettier --check --log-level warn .

lint:
    @pnpm -s eslint --quiet .

typecheck:
    @pnpm -s -r typecheck 2>&1 | grep -E "error" || true

# Changed packages under packages/ or apps/ (by folder name).
test-changed:
    @changed=$(git diff --name-only {{BASE}}...HEAD; git diff --name-only); \
    pkgs=$(echo "$changed" | sed -n 's#^\(packages\|apps\)/\([^/]*\)/.*#\2#p' | sort -u); \
    for p in $pkgs; do \
      if [ "$p" = web ]; then echo "e2e web"; pnpm -s e2e 2>&1 | tail -n 30; \
      elif [ "$p" = extension ]; then echo "test, e2e extension"; \
        pnpm -s --filter @glot-studio/extension test 2>&1 | tail -n 30; \
        pnpm -s --filter @glot-studio/extension e2e 2>&1 | tail -n 30; \
      else echo "test $p"; pnpm -s --filter "@glot-studio/$p" test 2>&1 | tail -n 30; fi; \
    done; \
    if [ -z "$pkgs" ]; then echo "no package changed"; fi

hygiene:
    @python3 scripts/check_repo_hygiene.py
    @python3 scripts/check_architecture.py --quiet
    @python3 scripts/check_contracts.py
    @python3 scripts/check_public.py

gen:
    @node scripts/gen-monaco-features.mjs

test-all:
    @pnpm -s -r test && pnpm -s e2e
