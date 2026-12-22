#!/usr/bin/env python3
"""Architecture checks over the code graph (scripts/code_graph.py). Run by CI on every pull request.

Errors (exit 1):
  1. Module map: every unit has a row in the root CLAUDE.md table with a "May depend on" column,
     and every row names a unit that exists.
  2. Dependency direction: a unit depends only on what its row allows. Dev dependencies and imports
     in test files may also use the names in "(tests use a, b)". "all packages" allows any unit.
  3. No dependency cycles between units.
  4. Imports (JS/TS): a relative import never reaches into another unit (use its package name);
     a workspace package is imported only through the subpaths its package.json `exports` lists;
     code outside tests never imports a folder that is not a unit.
  5. With `file_tables = true` in code-graph.toml: each unit's CLAUDE.md names every source file
     (by path, file name or a folder `dir/`), so the file table never falls behind the code.

Warnings (printed, exit 0): context files over `context_bytes` (default 4,000 bytes), which every
agent session that works in the folder loads.

  python3 scripts/check_architecture.py            all checks
  python3 scripts/check_architecture.py --quiet    errors only
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from code_graph import ROOT, build, is_test_path, load_config, owner_of_import  # noqa: E402

TESTS_RE = re.compile(r"\(\s*tests?\s+(?:use|only)\s*:?\s*([^)]*)\)", re.I)


def module_map(path: Path) -> list[tuple[str, str]]:
    """(unit key, allowed cell) rows of the first table whose header has "May depend on"."""
    rows, col = [], None
    for line in path.read_text().splitlines() if path.exists() else []:
        if not line.startswith("|"):
            if col is not None and rows:
                break
            col = None if col is None else col
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if col is None:
            low = [c.lower() for c in cells]
            if "may depend on" in low:
                col = low.index("may depend on")
            continue
        if set(cells[0]) <= {"-", ":", " "} or len(cells) <= col:
            continue
        key = re.findall(r"`([^`]+)`", cells[0])
        rows.append(((key[0] if key else cells[0]).strip(), cells[col]))
    return rows


def allowed_sets(cell: str, units: list[dict]) -> tuple[set[str] | None, set[str]]:
    """Units allowed in normal code (None = any) and extra units allowed in tests only."""
    def resolve(text: str) -> set[str]:
        tokens = re.findall(r"[@\w./-]+", text.replace("`", ""))
        return {u["name"] for u in units for t in tokens if t in u["aliases"]}

    tests = set()
    for m in TESTS_RE.finditer(cell):
        tests |= resolve(m.group(1))
    main = TESTS_RE.sub("", cell)
    if re.search(r"\ball (packages|units|crates|services)\b", main, re.I):
        return None, tests
    return resolve(main), tests


def check_map(units: list[dict], errors: list[str]) -> None:
    rows = module_map(ROOT / load_config().get("module_map", "CLAUDE.md"))
    if not rows:
        errors.append("CLAUDE.md: no module map (a table with a \"May depend on\" column)")
        return
    seen = set()
    for key, cell in rows:
        unit = next((u for u in units if key in u["aliases"]), None)
        if not unit:
            errors.append(f"CLAUDE.md module map: row `{key}` matches no crate or package; remove or rename it")
            continue
        seen.add(unit["name"])
        allowed, tests = allowed_sets(cell, units)
        if allowed is None:
            continue
        for dep, kind in sorted(unit["deps"].items()):
            ok = allowed | tests if kind == "dev" else allowed
            if dep not in ok:
                where = "tests of " if kind == "dev" else ""
                errors.append(f"{unit['path']}: {where}{unit['name']} depends on {dep}, which its module map row "
                              f"does not allow (\"{cell}\"); remove the dependency or change the map in review")
    for u in units:
        if u["name"] not in seen:
            errors.append(f"CLAUDE.md module map: no row for `{u['path']}` ({u['name']}); add one with \"May depend on\"")


def check_cycles(units: list[dict], errors: list[str]) -> None:
    edges = {u["name"]: [d for d, k in u["deps"].items() if k == "normal"] for u in units}
    state: dict[str, int] = {}

    def visit(n: str, stack: list[str]) -> None:
        state[n] = 1
        for d in edges.get(n, []):
            if state.get(d) == 1:
                errors.append("dependency cycle: " + " -> ".join(stack[stack.index(d):] + [n, d]))
            elif d not in state:
                visit(d, stack + [n])
        state[n] = 2

    for n in edges:
        if n not in state:
            visit(n, [])


def check_imports(units: list[dict], errors: list[str]) -> None:
    by_name = {u["name"]: u for u in units}
    for u in units:
        if u["kind"] == "crate":
            continue
        for f in u["files"]:
            for imp in f["imports"]:
                relative = not imp.startswith("@") and ":" not in imp and (ROOT / imp.split("/")[0]).exists()
                owner = owner_of_import(imp, units)
                if relative:
                    if owner and owner != u["name"]:
                        errors.append(f"{f['path']}: relative import of {imp} reaches into {owner}; "
                                      f"import it by its package name")
                    elif not owner and not is_test_path(f["path"]):
                        errors.append(f"{f['path']}: imports {imp}, outside every unit; move the code into a unit")
                elif owner and owner != u["name"]:
                    if u["kind"] == "package" and owner not in u["declared"]:
                        errors.append(f"{f['path']}: imports {owner}, which {u['path']}/package.json does not list")
                    sub = "." + imp[len(owner):].split("?")[0]
                    allowed = by_name[owner].get("subpaths", ["."])
                    if sub != "." and sub not in allowed:
                        errors.append(f"{f['path']}: imports {imp}, an internal path of {owner}; "
                                      f"use its public entry or add the subpath to its package.json exports")


def check_file_tables(units: list[dict], errors: list[str]) -> None:
    if not load_config().get("file_tables"):
        return
    for u in units:
        ctx = ROOT / u["path"] / "CLAUDE.md"
        text = ctx.read_text() if ctx.exists() else ""
        for f in u["files"]:
            inner = f["path"][len(u["path"]) + 1:]
            parts = inner.split("/")
            dirs = ["/".join(parts[:i]) + "/" for i in range(1, len(parts))]
            if is_test_path(inner) or any(d in text for d in dirs[1:]) or inner in text or f"`{parts[-1]}`" in text:
                continue
            errors.append(f"{u['path']}/CLAUDE.md: does not mention {inner}; add it to the file table")


def context_warnings(units: list[dict]) -> list[str]:
    limit = int(load_config().get("context_bytes", 4000))
    out = []
    for path in [ROOT / "CLAUDE.md"] + [ROOT / u["path"] / "CLAUDE.md" for u in units]:
        if path.exists() and path.stat().st_size > limit:
            out.append(f"{path.relative_to(ROOT)}: {path.stat().st_size:,} bytes, loaded by every session "
                       f"in this folder (aim under {limit:,}); move file lists to `code_graph.py files`")
    return out


def main(argv: list[str]) -> int:
    units = build()
    errors: list[str] = []
    check_map(units, errors)
    check_cycles(units, errors)
    check_imports(units, errors)
    check_file_tables(units, errors)
    if "--quiet" not in argv:
        for w in context_warnings(units):
            print("warning:", w)
    for e in errors:
        print("error:", e)
    print(f"architecture: {len(units)} units, {len(errors)} errors")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
