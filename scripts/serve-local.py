#!/usr/bin/env python3
"""Local stand-in for the TradeGlot conversion service, for development and private test builds.

Serves a built Studio (static files) and answers `convert/*` JSON-RPC requests at /api/engine by
running the `glot` CLI (the converter never ships in the browser).
This repository contains no converter: pass the path of a `glot` binary you built yourself.

    python3 scripts/serve-local.py --root apps/web/dist --glot path/to/glot
"""
import argparse
import functools
import http.server
import json
import os
import subprocess
import tempfile

ENDPOINT = "/api/engine"
MAX_SOURCE = 1_048_576  # ConvertParams.source maxLength
LANGUAGES = {"pine"}
TARGETS = {"pine-v6": "pine", "mql5": "mql5", "mql4": "mql4"}  # convert/export target to the CLI name


def rpc_error(rid, code, message, glt=None):
    err = {"code": code, "message": message}
    if glt:
        err["data"] = {"glt": glt}
    return {"jsonrpc": "2.0", "id": rid, "error": err}


def convert(glot, language, source):
    """Runs `glot convert <language>`; returns (result, None) or (None, (message, glt))."""
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, "input." + language)
        report = os.path.join(tmp, "report.json")
        with open(src, "w", encoding="utf-8") as f:
            f.write(source)
        proc = subprocess.run(
            [glot, "convert", language, src, "--out", os.path.join(tmp, "out.glot"),
             "--report", report],
            capture_output=True, text=True, timeout=60,
        )
        if proc.returncode != 0 or not os.path.exists(report):
            message = (proc.stderr or proc.stdout).strip().replace(src + ": ", "")
            glt = message.rsplit("(", 1)[-1].rstrip(")") if message.endswith(")") else None
            return None, (message or "conversion failed", glt if glt and glt.startswith("GLT-") else None)
        with open(report, encoding="utf-8") as f:
            return json.load(f), None


def export(glot, target, source):
    """Runs `glot export <target>`; the CLI exits 1 for an incomplete export but still reports it."""
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, "input.glot")
        report = os.path.join(tmp, "report.json")
        with open(src, "w", encoding="utf-8") as f:
            f.write(source)
        proc = subprocess.run(
            [glot, "export", TARGETS[target], src, "--out", os.path.join(tmp, "out"), "--report", report],
            capture_output=True, text=True, timeout=60,
        )
        if not os.path.exists(report):
            return None, ((proc.stderr or proc.stdout).strip().replace(src + ": ", "") or "export failed", None)
        with open(report, encoding="utf-8") as f:
            return json.load(f), None


class Handler(http.server.SimpleHTTPRequestHandler):
    glot = "glot"

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "content-type")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_POST(self):
        if self.path.rstrip("/") != ENDPOINT:
            self.send_error(404)
            return
        length = int(self.headers.get("content-length") or 0)
        try:
            req = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            return self.reply(rpc_error(None, -32700, "parse error"))
        rid, method = req.get("id"), str(req.get("method", ""))
        source = (req.get("params") or {}).get("source")
        target = (req.get("params") or {}).get("target")
        exporting = method == "convert/export" and target in TARGETS
        language = method.split("/", 1)[1] if method.startswith("convert/") else None
        if language not in LANGUAGES and not exporting:
            return self.reply(rpc_error(rid, -32601, f"method not served here: {method}"))
        if not isinstance(source, str) or len(source) > MAX_SOURCE:
            return self.reply(rpc_error(rid, -32602, "params.source must be a string up to 1 MiB"))
        result, err = export(self.glot, target, source) if exporting else convert(self.glot, language, source)
        if err:
            return self.reply(rpc_error(rid, -32602, err[0], err[1]))
        self.reply({"jsonrpc": "2.0", "id": rid, "result": result})

    def reply(self, body):
        data = json.dumps(body).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--root", default=".", help="folder with the built Studio")
    p.add_argument("--glot", required=True, help="path of the glot CLI binary")
    p.add_argument("--port", type=int, default=5288)
    a = p.parse_args()
    Handler.glot = os.path.abspath(a.glot)
    handler = functools.partial(Handler, directory=os.path.abspath(a.root))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", a.port), handler)
    print(f"Glot Studio at http://localhost:{a.port}/ (convert via {Handler.glot})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
