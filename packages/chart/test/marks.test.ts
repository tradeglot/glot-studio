import { describe, expect, it } from "vitest";
import { resolveColor } from "../src";
import type { ChartTheme } from "../src/theme";

const th = {
  up: "UP",
  down: "DOWN",
  accent: "ACC",
  muted: "MUTED",
  text: "FG",
  bg: "BG",
} as ChartTheme;

describe("resolveColor", () => {
  it("maps theme names to brand tokens and keeps program colors", () => {
    expect(resolveColor("up", th)).toBe("UP");
    expect(resolveColor("down", th)).toBe("DOWN");
    expect(resolveColor("neutral", th)).toBe("MUTED");
    expect(resolveColor("text", th)).toBe("FG");
    expect(resolveColor("background", th)).toBe("BG");
    expect(resolveColor("#22c55e14", th)).toBe("#22c55e14");
    expect(resolveColor(null, th)).toBeNull();
  });
});
