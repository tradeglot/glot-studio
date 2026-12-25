import { describe, expect, it } from "vitest";
import { ownAiState, parseOwnAi } from "../src/trader/own-ai";

describe("the switch for AI on the person's machine", () => {
  it("is hidden without a license, unless it is still on and must be turned off", () => {
    expect(parseOwnAi(null)).toBeNull();
    expect(parseOwnAi({ on: false, licensed: false })).toBeNull();
    expect(parseOwnAi({ on: false, licensed: null })).toBeNull();
    expect(ownAiState(parseOwnAi({ on: true, licensed: false })!)).toBe("ended");
    expect(ownAiState(parseOwnAi({ on: true, licensed: null })!)).toBe("unknown");
  });

  it("is ready when one machine is connected", () => {
    const a = (machines: unknown) =>
      ownAiState(parseOwnAi({ on: true, licensed: true, machines })!);
    expect(a([])).toBe("noMachine");
    expect(a([{ name: "Mac", online: false }, { online: true }])).toBe("offline");
    expect(a([{ name: "Mac" }, { name: "PC", online: true }])).toBe("ready");
  });
});
