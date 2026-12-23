import {
  LIMITS
} from "./chunk-KSMRSD2X.js";

// src/testing.ts
function denied(what) {
  const e = new Error(`PermissionDenied: ${what}`);
  e.name = "PermissionDenied";
  return e;
}
var CALLS = "beginPath moveTo lineTo rect fill stroke fillRect fillText save restore".split(" ");
var PROPERTIES = "fillStyle strokeStyle lineWidth globalAlpha font".split(" ");
function recordingSurface() {
  const operations = [];
  const add = (op) => {
    if (operations.length < LIMITS.overlayOperations) operations.push(op);
  };
  const surface = {};
  for (const name of CALLS)
    Object.defineProperty(surface, name, { value: (...args) => add([name, ...args]) });
  for (const name of PROPERTIES)
    Object.defineProperty(surface, name, {
      set: (v) => add([`=${name}`, v]),
      get: () => void 0
    });
  return { surface, operations };
}
function testHost(manifest, data = {}) {
  const permissions = manifest.permissions ?? {};
  const reads = (kind) => permissions.data?.read?.includes(kind) ?? false;
  const registry = (map, point) => (id, value) => {
    if (!manifest.contributes[point]?.some((c) => c.id === id))
      throw denied(`${point} "${id}" is not declared in the manifest`);
    map.set(id, value);
    return { dispose: () => void map.delete(id) };
  };
  const commands = /* @__PURE__ */ new Map();
  const panels = /* @__PURE__ */ new Map();
  const chartOverlays = /* @__PURE__ */ new Map();
  const reportSections = /* @__PURE__ */ new Map();
  const logs = [];
  const proposed = [];
  const candles = data.candles ?? [];
  const file = data.file ?? null;
  const ctx = {
    extension: { id: manifest.extension.id, version: manifest.extension.version },
    log: (message) => void logs.push(String(message).slice(0, LIMITS.logCharacters)),
    commands: { register: registry(commands, "commands") },
    panels: { register: registry(panels, "panels") },
    chart: { registerOverlay: registry(chartOverlays, "chartOverlays") },
    report: { registerSection: registry(reportSections, "reportSections") },
    data: {
      candles: async (range) => {
        if (!reads("candles")) throw denied("data.read candles");
        const { from = -Infinity, to = Infinity } = range ?? {};
        return candles.filter((b) => b.time >= from && b.time <= to);
      },
      series: async () => {
        if (!reads("series")) throw denied("data.read series");
        return data.series ?? {};
      }
    },
    editor: {
      activeText: async () => {
        if (!permissions.editor?.read) throw denied("editor.read");
        return file;
      },
      proposeEdit: async (edit) => {
        if (!permissions.editor?.propose) throw denied("editor.propose");
        if (!file) return "rejected";
        if (file.text.split(edit.old).length !== 2)
          throw new Error("`old` must occur exactly once");
        proposed.push(edit);
        return data.answer ?? "accepted";
      }
    },
    fetch: async (url, init) => {
      const { protocol, host } = new URL(url);
      if (protocol !== "https:") throw new Error("https only");
      if (!permissions.network?.includes(host)) throw denied(`network ${host}`);
      if (!data.fetch) throw new Error("no fetch in this test");
      return data.fetch(url, init);
    }
  };
  const registered = (map, id) => {
    const value = map.get(id);
    if (!value) throw new Error(`not registered: ${id}`);
    return value;
  };
  return {
    ctx,
    commands,
    panels,
    chartOverlays,
    reportSections,
    logs,
    proposed,
    drawOverlay(id, view = {}) {
      const { width = 800, height = 400, theme = "dark" } = view;
      const hi = Math.max(...candles.map((b) => b.high));
      const lo = Math.min(...candles.map((b) => b.low));
      const { surface, operations } = recordingSurface();
      const frame = {
        surface,
        bars: reads("candles") ? candles : [],
        firstIndex: 0,
        x: (i) => (i + 0.5) * width / Math.max(1, candles.length),
        y: (price) => (hi - price) / (hi - lo || 1) * height,
        width,
        height,
        theme
      };
      registered(chartOverlays, id).draw(frame);
      return operations;
    },
    async renderReport(id, report) {
      return registered(reportSections, id).render(reads("report") ? report : null);
    }
  };
}
export {
  testHost
};
