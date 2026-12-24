// src/manifest.ts
import { Ajv2020 } from "ajv/dist/2020.js";
import { parse } from "smol-toml";

// ../../schema/manifest.schema.json
var manifest_schema_default = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://schemas.tradeglot.com/extension-api/1.0/manifest.schema.json",
  title: "Glot extension manifest 1.0",
  description: "The parsed form of glot-extension.toml. Spec: spec/extension-api-1.0.md.",
  type: "object",
  required: ["extension", "contributes"],
  properties: {
    extension: {
      type: "object",
      required: ["id", "name", "version", "publisher", "description", "license", "api"],
      properties: {
        id: {
          type: "string",
          pattern: "^[a-z0-9][a-z0-9-]{1,38}\\.[a-z0-9][a-z0-9-]{1,63}$"
        },
        name: { type: "string", minLength: 1, maxLength: 60 },
        version: { type: "string", pattern: "^[0-9]+\\.[0-9]+\\.[0-9]+(-[0-9A-Za-z.-]+)?$" },
        publisher: { type: "string", pattern: "^[a-z0-9][a-z0-9-]{1,38}$" },
        description: { type: "string", minLength: 1, maxLength: 300 },
        license: { type: "string", description: "SPDX identifier" },
        api: { type: "string", pattern: "^\\^1\\.[0-9]+$" },
        engine_protocol: { type: "string", pattern: "^\\^1\\.[0-9]+$" },
        main: {
          type: "string",
          pattern: "^(?!/)(?!.*(^|/)\\.\\.?(/|$))[A-Za-z0-9._/-]+\\.js$"
        },
        homepage: { type: "string", pattern: "^https://" }
      },
      additionalProperties: false
    },
    permissions: {
      type: "object",
      properties: {
        chart: {
          type: "object",
          properties: { overlay: { type: "boolean" } },
          additionalProperties: false
        },
        data: {
          type: "object",
          properties: {
            read: {
              type: "array",
              items: { enum: ["candles", "series", "report"] },
              uniqueItems: true
            }
          },
          additionalProperties: false
        },
        editor: {
          type: "object",
          properties: { read: { type: "boolean" }, propose: { type: "boolean" } },
          additionalProperties: false
        },
        network: {
          type: "array",
          items: {
            type: "string",
            pattern: "^(?!-)[a-z0-9-]{1,63}(\\.[a-z0-9-]{1,63})*\\.[a-z][a-z0-9-]{1,62}$"
          },
          uniqueItems: true,
          maxItems: 10
        }
      },
      additionalProperties: false
    },
    contributes: {
      type: "object",
      minProperties: 1,
      properties: {
        panels: {
          type: "array",
          items: {
            type: "object",
            required: ["id", "title", "location"],
            properties: {
              id: { $ref: "#/$defs/LocalId" },
              title: { $ref: "#/$defs/Title" },
              location: { enum: ["side", "bottom"] }
            },
            additionalProperties: false
          }
        },
        commands: {
          type: "array",
          items: {
            type: "object",
            required: ["id", "title"],
            properties: {
              id: { $ref: "#/$defs/LocalId" },
              title: { $ref: "#/$defs/Title" },
              keybinding: {
                type: "string",
                pattern: "^(?=.*(ctrl|cmd|alt)\\+)((ctrl|cmd|alt|shift)\\+)+[a-z0-9]$"
              }
            },
            additionalProperties: false
          }
        },
        chartOverlays: {
          type: "array",
          items: {
            type: "object",
            required: ["id", "title"],
            properties: {
              id: { $ref: "#/$defs/LocalId" },
              title: { $ref: "#/$defs/Title" }
            },
            additionalProperties: false
          }
        },
        reportSections: {
          type: "array",
          items: {
            type: "object",
            required: ["id", "title"],
            properties: {
              id: { $ref: "#/$defs/LocalId" },
              title: { $ref: "#/$defs/Title" }
            },
            additionalProperties: false
          }
        },
        themes: {
          type: "array",
          items: {
            type: "object",
            required: ["id", "title", "kind", "path"],
            properties: {
              id: { $ref: "#/$defs/LocalId" },
              title: { $ref: "#/$defs/Title" },
              kind: { enum: ["dark", "light"] },
              path: {
                type: "string",
                pattern: "^(?!/)(?!.*(^|/)\\.\\.?(/|$))[A-Za-z0-9._/-]+\\.json$"
              }
            },
            additionalProperties: false
          }
        }
      },
      additionalProperties: false
    }
  },
  additionalProperties: false,
  $defs: {
    LocalId: { type: "string", pattern: "^[a-z0-9][a-z0-9-]{0,63}$" },
    Title: { type: "string", minLength: 1, maxLength: 60 }
  }
};

// ../../schema/theme.schema.json
var theme_schema_default = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: "https://schemas.tradeglot.com/extension-api/1.0/theme.schema.json",
  title: "Glot extension theme 1.0",
  description: "A theme file named in contributes.themes. Spec: spec/extension-api-1.0.md \xA75.",
  type: "object",
  minProperties: 1,
  properties: {
    bg: { $ref: "#/$defs/Color", description: "Page and editor background" },
    surface: { $ref: "#/$defs/Color", description: "Panels and cards" },
    surface2: { $ref: "#/$defs/Color", description: "Raised or selected surfaces" },
    border: { $ref: "#/$defs/Color", description: "Lines between surfaces" },
    text: { $ref: "#/$defs/Color", description: "Main text" },
    muted: { $ref: "#/$defs/Color", description: "Secondary text" },
    accent: { $ref: "#/$defs/Color", description: "Highlights and focus" }
  },
  additionalProperties: false,
  $defs: {
    Color: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" }
  }
};

// src/manifest.ts
var manifestSchema = manifest_schema_default;
var themeSchema = theme_schema_default;
var ajv = new Ajv2020({ allErrors: true, strict: false });
var validateManifest = ajv.compile(manifestSchema);
var validateTheme = ajv.compile(themeSchema);
var CODE_POINTS = ["panels", "commands", "chartOverlays", "reportSections"];
var schemaErrors = (errors) => (errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message ?? ""}`);
function crossChecks(m) {
  const errors = [];
  const c = m.contributes;
  if (!m.extension.id.startsWith(`${m.extension.publisher}.`)) {
    errors.push("/extension/id must start with the publisher name and a dot");
  }
  if (c.chartOverlays?.length && !m.permissions?.chart?.overlay) {
    errors.push("/permissions/chart/overlay must be true to contribute chart overlays");
  }
  const needsCode = CODE_POINTS.some((k) => (c[k]?.length ?? 0) > 0);
  if (needsCode && !m.extension.main)
    errors.push("/extension/main is required for code contributions");
  if (!needsCode && m.extension.main) errors.push("/extension/main is set but nothing needs code");
  const seen = /* @__PURE__ */ new Set();
  for (const [kind, items] of Object.entries(c)) {
    for (const item of items ?? []) {
      if (seen.has(item.id)) errors.push(`/contributes/${kind}: id "${item.id}" is used twice`);
      seen.add(item.id);
    }
  }
  return errors;
}
function checkManifestData(data) {
  if (!validateManifest(data)) return { ok: false, errors: schemaErrors(validateManifest.errors) };
  const manifest = data;
  const errors = crossChecks(manifest);
  return errors.length ? { ok: false, errors } : { ok: true, errors: [], manifest };
}
function checkManifest(tomlText) {
  let data;
  try {
    data = parse(tomlText);
  } catch (e) {
    return { ok: false, errors: [`TOML: ${e.message.split("\n")[0]}`] };
  }
  return checkManifestData(data);
}
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function checkTheme(data) {
  if (!validateTheme(data)) return schemaErrors(validateTheme.errors);
  const theme = data;
  const errors = [];
  for (const fg of ["text", "muted"])
    for (const bg of ["bg", "surface", "surface2"]) {
      const [a, b] = [theme[fg], theme[bg]];
      if (!a || !b) continue;
      const ratio = contrast(a, b);
      if (ratio < 4.5)
        errors.push(`/${fg} on /${bg} has contrast ${ratio.toFixed(2)}:1; 4.5:1 is the minimum`);
    }
  return errors;
}

export {
  manifestSchema,
  themeSchema,
  checkManifestData,
  checkManifest,
  contrast,
  checkTheme
};
