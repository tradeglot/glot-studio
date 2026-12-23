// The sandbox an extension runs in (spec §4): an iframe with `sandbox="allow-scripts"` (opaque
// origin: no Studio DOM, storage or cookies), a content security policy that allows network
// requests only to the manifest's hosts, and a small bridge that turns the context API into
// messages to the Studio, which checks every call against the manifest.

/** Content security policy for one extension: scripts inline and from blob:, fetch to its hosts. */
export function sandboxCsp(hosts: string[]): string {
  const connect = hosts.length ? hosts.map((h) => `https://${h}`).join(" ") : "'none'";
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline' blob:",
    "style-src 'unsafe-inline'",
    `connect-src ${connect}`,
    "img-src data: blob:",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");
}

// Runs inside the iframe. Kept as plain ES2020 so it needs no build step.
const BRIDGE = String.raw`
(() => {
  const parent = window.parent;
  const pending = new Map();
  const handlers = { command: new Map(), report: new Map(), overlay: new Map(), panel: new Map() };
  const SURFACE_CALLS = ["beginPath", "moveTo", "lineTo", "rect", "fill", "stroke", "fillRect", "fillText", "save", "restore"];
  const SURFACE_PROPS = ["fillStyle", "strokeStyle", "lineWidth", "globalAlpha", "font"];
  // Overlays draw on a recording surface; the Studio replays the operations on the chart.
  const record = () => {
    const ops = [];
    const surface = {};
    for (const name of SURFACE_CALLS)
      surface[name] = (...args) => { if (ops.length < 5000) ops.push([name, ...args]); };
    for (const name of SURFACE_PROPS)
      Object.defineProperty(surface, name, {
        set: (v) => { if (ops.length < 5000) ops.push(["=" + name, v]); },
        get: () => undefined,
      });
    return { ops, surface };
  };
  const drawOverlay = (overlay, a) => {
    const { ops, surface } = record();
    const v = a.view;
    overlay.draw({
      surface,
      bars: a.bars,
      firstIndex: v.first,
      x: (i) => v.plotW - (v.end - i + 0.5) * v.barWidth,
      y: (p) => ((v.hi - p) / (v.hi - v.lo)) * (v.mainH - 8) + 4,
      width: v.plotW,
      height: v.mainH,
      theme: a.theme,
    });
    return ops;
  };
  let seq = 0;
  const post = (m) => parent.postMessage(m, "*");
  const call = (method, args) =>
    new Promise((resolve, reject) => {
      const n = ++seq;
      pending.set(n, { resolve, reject });
      post({ t: "call", n, method, args });
    });
  const disposable = (kind, id) => ({
    dispose() {
      handlers[kind]?.delete(id);
      post({ t: "unregister", kind, id });
    },
  });
  const register = (kind, id, value) => {
    if (handlers[kind]) handlers[kind].set(id, value);
    post({ t: "register", kind, id });
    return disposable(kind, id);
  };
  const setColors = (colors) => {
    for (const [k, v] of Object.entries(colors || {}))
      document.documentElement.style.setProperty("--tg-" + k, v);
  };
  let module = null;
  let ext = { id: "", version: "" };
  const ctx = {
    get extension() { return ext; },
    log: (message) => post({ t: "log", text: String(message) }),
    commands: { register: (id, handler) => register("command", id, handler) },
    report: { registerSection: (id, section) => register("report", id, section) },
    panels: { register: (id, provider) => register("panel", id, provider) },
    chart: { registerOverlay: (id, overlay) => register("overlay", id, overlay) },
    data: {
      candles: (range) => call("candles", range ?? null),
      series: () => call("series", null),
    },
    editor: {
      activeText: () => call("activeText", null),
      proposeEdit: (edit) => call("proposeEdit", edit),
    },
    fetch: (url, init) => {
      if (!String(url).startsWith("https://")) return Promise.reject(new Error("https only"));
      return fetch(url, init);
    },
  };
  const invoke = async (kind, id, args) => {
    const h = handlers[kind]?.get(id);
    if (!h) throw new Error("not registered: " + id);
    if (kind === "command") return h(args);
    if (kind === "overlay") return drawOverlay(h, args);
    return h.render(args);
  };
  window.addEventListener("message", async (e) => {
    if (e.source !== parent) return;
    const m = e.data || {};
    if (m.t === "result" && pending.has(m.n)) {
      const p = pending.get(m.n);
      pending.delete(m.n);
      if (m.ok) return p.resolve(m.value);
      const error = new Error(m.error);
      if (m.error.startsWith("PermissionDenied")) error.name = "PermissionDenied";
      p.reject(error);
    } else if (m.t === "colors") {
      setColors(m.colors);
    } else if (m.t === "deactivate") {
      try {
        await module?.deactivate?.();
      } catch (err) {
        ctx.log("deactivate: " + String(err && err.message || err));
      }
      post({ t: "deactivated" });
    } else if (m.t === "invoke") {
      try {
        const value = await invoke(m.kind, m.id, m.args);
        post({ t: "result", n: m.n, ok: true, value: value ?? null });
      } catch (err) {
        post({ t: "result", n: m.n, ok: false, error: String(err && err.message || err) });
      }
    } else if (m.t === "init") {
      ext = Object.freeze({ id: m.id, version: m.version });
      try {
        const url = URL.createObjectURL(new Blob([m.code], { type: "text/javascript" }));
        const mod = await import(url);
        const def = mod.default || mod;
        if (typeof def.activate !== "function") throw new Error("the module has no activate()");
        module = def;
        await def.activate(ctx);
        if (m.panel) {
          // A panel frame: style it from the Studio's colors and let the provider render.
          setColors(m.colors);
          document.body.style.cssText =
            "margin:0;padding:8px;font:13px system-ui,sans-serif;background:var(--tg-bg);color:var(--tg-text)";
          const provider = handlers.panel.get(m.panel);
          if (!provider) throw new Error("panel not registered: " + m.panel);
          await provider.render(document.body);
        }
        post({ t: "ready" });
      } catch (err) {
        post({ t: "failed", error: String(err && err.message || err) });
      }
    }
  });
  post({ t: "loaded" });
})();
`;

/** The iframe document for an extension that may reach `hosts`. */
export function sandboxDocument(hosts: string[]): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${sandboxCsp(hosts)}"></head><body><script>${BRIDGE}</script></body></html>`;
}
