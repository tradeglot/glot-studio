#!/usr/bin/env python3
"""Cross-repository contract checks: names in this code must match the public contract repos.

Each `[[contracts]]` entry of code-graph.toml names a contract repository, the file in it, a kind,
and the code files that implement or call it. Kinds:
  protocol-methods  Engine Protocol method table (`| family | method, method |`) vs "family/method"
                    strings in code. A method in code but not in the spec is an error; spec methods
                    not in code are listed only with --verbose (later phases).
  mcp-tools         `tools[].name` of a tools.json vs `"name" =>` match arms in code; must be equal.
`known_drift` lists names allowed to differ until the contract change merges (say which PR).

The contract repos are found at `--contracts DIR/<repo name>` (CI checks them out into
.contracts/), else next to this repository (../glot-engine-protocol). Missing repo: skipped with a note.

  python3 scripts/check_contracts.py [--contracts .contracts] [--verbose]
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from code_graph import ROOT, load_config  # noqa: E402


def spec_methods(text: str) -> set[str]:
    """Methods of the table whose header starts with "Family"; a blank family cell continues the row above."""
    methods, family, in_table = set(), None, False
    for line in text.splitlines():
        if not line.startswith("|"):
            in_table = False
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if cells[0].lower() == "family":
            in_table = True
            continue
        if not in_table or len(cells) < 2 or re.fullmatch(r"[-: ]+", cells[0]):
            continue
        fam = re.findall(r"`([a-z$]+)`", cells[0])
        family = fam[0] if fam else (family if not cells[0] else None)
        if family:
            methods |= {f"{family}/{m}" for m in re.findall(r"`([A-Za-z.]+)`", cells[1])}
    return methods


def code_methods(text: str, families: set[str]) -> set[str]:
    return {m for m in re.findall(r"[\"']([a-z]+/[A-Za-z.]+)[\"']", text) if m.split("/")[0] in families}


def mcp_tools(text: str) -> set[str]:
    return {t["name"] for t in json.loads(text).get("tools", [])}


MCP_METHODS = {"initialize", "ping"}  # MCP's own methods, matched in the same dispatch code


def code_tools(text: str) -> set[str]:
    return set(re.findall(r"^\s*\"([a-z][a-z0-9_]*)\"\s*=>", text, re.M)) - MCP_METHODS


def find_repo(name: str, base: Path | None) -> Path | None:
    for cand in ([base / name] if base else []) + [ROOT / ".contracts" / name, ROOT.parent / name]:
        if cand.is_dir():
            return cand
    return None


def check(entry: dict, base: Path | None, verbose: bool) -> list[str]:
    repo = entry["repo"].split("/")[-1]
    where = find_repo(repo, base)
    if not where:
        print(f"note: {entry['name']}: {repo} not found; skipped (CI checks it out)")
        return []
    spec_text = (where / entry["spec"]).read_text()
    code_text = "\n".join((ROOT / p).read_text() for p in entry["code"])
    drift = set(entry.get("known_drift", []))
    errors = []
    if entry["kind"] == "protocol-methods":
        spec = spec_methods(spec_text)
        code = code_methods(code_text, {m.split("/")[0] for m in spec})
        for m in sorted(code - spec - drift):
            errors.append(f"{entry['name']}: `{m}` is used here but not in {repo}/{entry['spec']}; "
                          f"add it to the spec first (1.x: optional methods only)")
        if verbose:
            print(f"{entry['name']}: not used here yet: " + ", ".join(sorted(spec - code)))
    elif entry["kind"] == "mcp-tools":
        spec, code = mcp_tools(spec_text), code_tools(code_text)
        for t in sorted((code - spec) - drift):
            errors.append(f"{entry['name']}: tool `{t}` is served but missing from {repo}/{entry['spec']}")
        for t in sorted((spec - code) - drift):
            errors.append(f"{entry['name']}: {repo}/{entry['spec']} lists `{t}`, which the server does not serve")
    else:
        errors.append(f"{entry['name']}: unknown kind {entry['kind']}")
    for name in sorted(drift):
        print(f"note: {entry['name']}: `{name}` allowed as known drift; remove it once the contract change merges")
    return errors


def main(argv: list[str]) -> int:
    base = Path(argv[argv.index("--contracts") + 1]).resolve() if "--contracts" in argv else None
    errors = []
    entries = load_config().get("contracts", [])
    for entry in entries:
        errors += check(entry, base, "--verbose" in argv)
    for e in errors:
        print("error:", e)
    print(f"contracts: {len(entries)} checked, {len(errors)} errors")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
