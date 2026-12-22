#!/usr/bin/env python3
"""Code graph of this repository: units (crates, packages, services), files, exports, dependencies.

Built from the source on every call (nothing generated to keep in sync). Ask it before opening
files, so an agent reads a few lines instead of whole folders:

  python3 scripts/code_graph.py                 one line per unit: path, files, internal deps
  python3 scripts/code_graph.py unit NAME       purpose, deps, dependents, public API, ADRs
  python3 scripts/code_graph.py files NAME      every source file with its first comment line
  python3 scripts/code_graph.py where SYMBOL    which file exports or declares SYMBOL (file:line)
  python3 scripts/code_graph.py users TARGET    files that import a unit or a file (impact of a change)
  python3 scripts/code_graph.py rdeps NAME      units that depend on NAME, transitively
  python3 scripts/code_graph.py refs TGS-7      files that cite an ADR, TGS standard or contract
  python3 scripts/code_graph.py json            the whole graph as JSON

Units come from the Cargo workspace, pnpm-workspace.yaml, and `units` globs in code-graph.toml.
Architecture rules over this graph: scripts/check_architecture.py. Template: tradeglot/templates/code-repo.
"""
from __future__ import annotations

import json
import os
import re
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP_DIRS = {"node_modules", "dist", "out", "target", "coverage", ".git", "test-results",
             "playwright-report", ".wrangler", ".turbo", "pkg"}
JS_EXT = (".ts", ".tsx", ".mts", ".js", ".mjs", ".cjs")
REF_RE = re.compile(r"\b(ADR-\d{4}|TGS-\d{1,2})\b")
JS_IMPORT_RE = re.compile(
    r"""(?:^|[;\s])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]"""
    r"""|(?:^|[;\s])import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)"""
    r"""|\brequire\(\s*['"]([^'"]+)['"]\s*\)""", re.M)
JS_EXPORT_RE = re.compile(
    r"^export\s+(?:default\s+)?(?:declare\s+)?(?:async\s+)?"
    r"(?:function\*?|class|const|let|var|interface|type|enum|abstract\s+class)\s+([A-Za-z_$][\w$]*)", re.M)
JS_EXPORT_LIST_RE = re.compile(r"^export\s+(?:type\s+)?\{([^}]*)\}", re.M)
RS_PUB_RE = re.compile(
    r"^pub\s+(?:async\s+)?(?:unsafe\s+)?(fn|struct|enum|trait|type|const|static|mod|use|macro_rules!)\s+([^;{(<=:]+)", re.M)


def load_config() -> dict:
    path = ROOT / "code-graph.toml"
    return tomllib.loads(path.read_text()) if path.exists() else {}


def rel(p: Path) -> str:
    return p.resolve().relative_to(ROOT).as_posix()


def is_test_path(path: str) -> bool:
    return bool(re.search(r"(^|/)(tests?|e2e|__tests__|benches)/|\.(test|spec)\.[a-z]+$", path))


def first_comment(text: str) -> str:
    """First sentence of the leading comment: //! or /// in Rust, // or /** */ in JS."""
    lines = []
    for line in text.splitlines():
        s = line.strip()
        if not s and not lines:
            continue
        m = re.match(r"^(//[!/]?|/\*\*?|\*(?!/)|#)\s?(.*)$", s)
        if not m or s.startswith("#!") or s.startswith("#["):
            if lines or not s.startswith(("#!", "#[", '"use')):
                break
            continue
        body = m.group(2).rstrip("*/ ").strip()
        if not body and lines:
            break
        if body:
            lines.append(body)
    text = " ".join(lines)
    m = re.match(r"(.+?\.)(\s|$)", text)
    return (m.group(1) if m else text).rstrip(":")[:160]


def walk(base: Path, exts: tuple[str, ...]) -> list[Path]:
    found = []
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS and not d.startswith("."))
        found += [Path(dirpath, f) for f in sorted(filenames) if f.endswith(exts)]
    return found


def new_unit(name: str, path: str, kind: str, about: str = "") -> dict:
    aliases = {name, path, path.rsplit("/", 1)[-1] if kind == "service" else name,
               name.split("/")[-1], name.replace("-", "_")}
    return {"name": name, "path": path, "kind": kind, "about": about, "aliases": sorted(aliases),
            "deps": {}, "external": [], "entry": "", "exports": [], "files": [], "refs": []}


def cargo_units() -> list[dict]:
    manifest = ROOT / "Cargo.toml"
    if not manifest.exists():
        return []
    ws = tomllib.loads(manifest.read_text()).get("workspace", {})
    units, raw = [], {}
    for pattern in ws.get("members", []):
        for member in sorted(ROOT.glob(pattern)):
            data = tomllib.loads((member / "Cargo.toml").read_text())
            pkg = data.get("package", {})
            unit = new_unit(pkg.get("name", member.name), rel(member), "crate", pkg.get("description", ""))
            units.append(unit)
            raw[unit["name"]] = data
    names = {u["name"] for u in units}
    for unit in units:
        data = raw[unit["name"]]
        tables = [(k, data.get(k, {})) for k in ("dependencies", "build-dependencies", "dev-dependencies")]
        tables += [(k, t.get(k, {})) for t in data.get("target", {}).values() for k in ("dependencies", "dev-dependencies")]
        for kind, table in tables:
            for key, spec in table.items():
                dep = spec.get("package", key) if isinstance(spec, dict) else key
                if dep in names:
                    if unit["deps"].get(dep) != "normal":
                        unit["deps"][dep] = "dev" if kind == "dev-dependencies" else "normal"
                elif dep not in unit["external"]:
                    unit["external"].append(dep)
        unit["entry"] = next((f"{unit['path']}/src/{f}" for f in ("lib.rs", "main.rs")
                              if (ROOT / unit["path"] / "src" / f).exists()), "")
    return units


def js_package_globs() -> list[str]:
    ws = ROOT / "pnpm-workspace.yaml"
    if not ws.exists():
        return []
    return re.findall(r"^\s*-\s*['\"]?([^'\"\n#]+?)['\"]?\s*$", ws.read_text(), re.M)


def js_entry(pkg: dict, base: Path) -> str:
    exports = pkg.get("exports")
    if isinstance(exports, dict):
        exports = exports.get(".", next(iter(exports.values()), None))
    if isinstance(exports, dict):
        exports = exports.get("import") or exports.get("default")
    for cand in (exports, pkg.get("module"), pkg.get("main"), "src/index.ts", "src/main.ts",
                 "src/worker.mjs", "src/worker.ts", "src/index.mjs", "index.mjs"):
        if isinstance(cand, str) and (base / cand).is_file():
            return rel(base / cand)
    return ""


def js_units(cfg: dict) -> list[dict]:
    units = []
    globs = js_package_globs()
    for pattern in globs + list(cfg.get("units", [])):
        for base in sorted(p for p in ROOT.glob(pattern) if p.is_dir()):
            if any(u["path"] == rel(base) for u in units):
                continue
            pj = base / "package.json"
            # As pnpm does: a folder another branch left behind (node_modules only) is no package.
            if pattern in globs and not pj.exists():
                continue
            pkg = json.loads(pj.read_text()) if pj.exists() else {}
            unit = new_unit(pkg.get("name", rel(base)), rel(base), "package" if pkg else "service",
                            pkg.get("description", ""))
            unit["entry"] = js_entry(pkg, base)
            unit["declared"] = []
            unit["package_json"] = pkg
            units.append(unit)
    names = {u["name"] for u in units}
    for unit in units:
        pkg = unit.pop("package_json")
        for kind, key in (("normal", "dependencies"), ("normal", "peerDependencies"), ("dev", "devDependencies")):
            for dep in pkg.get(key, {}):
                if dep in names:
                    unit["deps"].setdefault(dep, kind)
                    unit["declared"].append(dep)
                elif dep not in unit["external"]:
                    unit["external"].append(dep)
        unit["subpaths"] = sorted(pkg["exports"]) if isinstance(pkg.get("exports"), dict) else ["."]
    return units


def resolve_js(from_file: str, spec: str) -> str:
    target = os.path.normpath(os.path.join(os.path.dirname(from_file), spec))
    stem = re.sub(r"\.(js|mjs|jsx)$", "", target)
    for cand in (target, stem + ".ts", stem + ".tsx", stem + ".mts", target + ".ts", target + ".tsx",
                 target + ".js", target + ".mjs", target + "/index.ts", target + "/index.js"):
        if (ROOT / cand).is_file():
            return cand
    return target


def scan_files(unit: dict, crate_idents: dict[str, str]) -> None:
    base = ROOT / unit["path"]
    rust = unit["kind"] == "crate"
    paths = walk(base / "src", (".rs",)) if rust else walk(base, JS_EXT)
    refs = set()
    for path in paths:
        text = path.read_text(errors="replace")
        f = {"path": rel(path), "about": first_comment(text), "imports": [], "exports": [], "refs": []}
        if rust:
            for m in RS_PUB_RE.finditer(text):
                line = text.count("\n", 0, m.start()) + 1
                for name in re.findall(r"\b([A-Za-z_]\w*)\b(?!::)", m.group(2).split(" as ")[-1]):
                    if name not in {"crate", "self", "super", "pub"}:
                        f["exports"].append([name, line, m.group(1)])
            f["imports"] = sorted({crate_idents[i] for i in re.findall(r"\b([a-z][a-z0-9_]*)::", text)
                                   if i in crate_idents and crate_idents[i] != unit["name"]})
        else:
            for m in JS_IMPORT_RE.finditer(text):
                spec = next(g for g in m.groups() if g)
                f["imports"].append(resolve_js(f["path"], spec) if spec.startswith(".") else spec)
            f["imports"] = sorted(set(f["imports"]))
            for m in JS_EXPORT_RE.finditer(text):
                f["exports"].append([m.group(1), text.count("\n", 0, m.start()) + 1, "export"])
            for m in re.finditer(r"^export\s+\*\s+from\s+['\"]([^'\"]+)['\"]", text, re.M):
                f["exports"].append(["*", text.count("\n", 0, m.start()) + 1, resolve_js(f["path"], m.group(1))])
            for m in JS_EXPORT_LIST_RE.finditer(text):
                line = text.count("\n", 0, m.start()) + 1
                for item in m.group(1).split(","):
                    name = item.strip().removeprefix("type ").split(" as ")[-1].strip()
                    if name:
                        f["exports"].append([name, line, "export"])
        f["refs"] = sorted(set(REF_RE.findall(text)))
        refs.update(f["refs"])
        unit["files"].append(f)
    ctx = base / "CLAUDE.md"
    if ctx.exists():
        refs.update(REF_RE.findall(ctx.read_text()))
    unit["refs"] = sorted(refs)
    by_path = {f["path"]: f for f in unit["files"]}
    unit["exports"] = public_names(by_path, unit["entry"], set())
    entry = by_path.get(unit["entry"])
    if not unit["about"] and entry:
        unit["about"] = entry["about"]
    if not unit["about"] and ctx.exists():
        para = [ln for ln in ctx.read_text().splitlines() if ln.strip() and not ln.startswith(("#", "|", "-"))]
        unit["about"] = first_comment("// " + para[0]) if para else ""


def public_names(by_path: dict, path: str, seen: set) -> list[str]:
    """Names a file exports, following `export * from` inside the unit."""
    if path in seen or path not in by_path:
        return []
    seen.add(path)
    names = []
    for name, _line, kind in by_path[path]["exports"]:
        names += public_names(by_path, kind, seen) if name == "*" else [name]
    return list(dict.fromkeys(names))


def build() -> list[dict]:
    cfg = load_config()
    units = cargo_units() + js_units(cfg)
    idents = {u["name"].replace("-", "_"): u["name"] for u in units if u["kind"] == "crate"}
    for unit in units:
        scan_files(unit, idents)
    by_name = {u["name"]: u for u in units}
    for unit in units:  # imports seen in code count as dependencies too
        for f in unit["files"]:
            for imp in f["imports"]:
                dep = owner_of_import(imp, units)
                if dep and dep != unit["name"] and dep in by_name:
                    kind = "dev" if is_test_path(f["path"]) else "normal"
                    if unit["deps"].get(dep) != "normal":
                        unit["deps"][dep] = kind
    return units


def owner_of_import(imp: str, units: list[dict]) -> str | None:
    """Unit that an import points into: a package name (bare import) or a path inside a unit."""
    for u in units:
        if u["kind"] == "crate" and imp == u["name"]:
            return u["name"]
        if u["kind"] != "crate" and (imp == u["name"] or imp.startswith(u["name"] + "/")):
            return u["name"]
    for u in sorted(units, key=lambda x: -len(x["path"])):
        if imp == u["path"] or imp.startswith(u["path"] + "/"):
            return u["name"]
    return None


def find_unit(units: list[dict], key: str) -> dict:
    for u in units:
        if key in u["aliases"] or key == u["path"]:
            return u
    sys.exit(f"no unit `{key}`; units: " + ", ".join(u["name"] for u in units))


def closure(units: list[dict], start: str, reverse: bool) -> list[str]:
    edges = {u["name"]: set(u["deps"]) for u in units}
    if reverse:
        edges = {n: {u for u, ds in edges.items() if n in ds} for n in edges}
    seen, todo = [], list(edges.get(start, ()))
    while todo:
        n = todo.pop(0)
        if n not in seen:
            seen.append(n)
            todo += sorted(edges.get(n, ()))
    return seen


def main(argv: list[str]) -> int:
    units = build()
    cmd, arg = (argv + ["summary", ""])[:2] if argv else ("summary", "")
    if cmd == "summary":
        for u in units:
            deps = ", ".join(d + ("(dev)" if k == "dev" else "") for d, k in sorted(u["deps"].items()))
            print(f"{u['name']}  [{u['path']}, {len(u['files'])} files]  -> {deps or 'none'}")
    elif cmd == "unit":
        u = find_unit(units, arg)
        print(f"{u['name']} ({u['kind']}, {u['path']}): {u['about']}")
        print("entry:", u["entry"] or "-")
        print("depends on:", ", ".join(f"{d} ({k})" for d, k in sorted(u["deps"].items())) or "none")
        print("used by:", ", ".join(sorted(x["name"] for x in units if u["name"] in x["deps"])) or "none")
        print("external:", ", ".join(sorted(u["external"])) or "none")
        print("public API:", ", ".join(u["exports"]) or "-")
        print("cites:", ", ".join(u["refs"]) or "-")
    elif cmd == "files":
        for f in find_unit(units, arg)["files"]:
            print(f"{f['path']}: {f['about']}")
    elif cmd == "where":
        hits = [(f["path"], e) for u in units for f in u["files"] for e in f["exports"] if e[0] == arg]
        hits = hits or [(f["path"], e) for u in units for f in u["files"] for e in f["exports"]
                        if arg.lower() in e[0].lower()]
        for path, (name, line, kind) in hits[:40]:
            print(f"{path}:{line}  {kind} {name}")
    elif cmd == "users":
        target = next((u for u in units if arg in u["aliases"]), None)
        for u in units:
            for f in u["files"]:
                hit = any(owner_of_import(i, units) == target["name"] for i in f["imports"]) if target \
                    else any(i == arg or i.startswith(arg.rstrip("/") + "/") for i in f["imports"])
                if hit and (not target or u is not target):
                    print(f["path"])
    elif cmd in ("deps", "rdeps"):
        print("\n".join(closure(units, find_unit(units, arg)["name"], cmd == "rdeps")) or "none")
    elif cmd == "refs":
        for u in units:
            for f in u["files"]:
                if arg in f["refs"]:
                    print(f["path"])
    elif cmd == "json":
        json.dump(units, sys.stdout, indent=1)
        print()
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
