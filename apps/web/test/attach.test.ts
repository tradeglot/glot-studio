import { describe, expect, it } from "vitest";
import { isTextFile, linkOf } from "../src/ui/assistant/attach";
import { elapsed } from "../src/ui/assistant/mic";

describe("chat attachments", () => {
  it("takes https links only", () => {
    expect(linkOf(" https://example.com/news ")).toBe("https://example.com/news");
    expect(linkOf("http://example.com")).toBeNull();
    expect(linkOf("https://localhost")).toBeNull();
    expect(linkOf("not a link")).toBeNull();
  });
  it("reads text documents and code, not PDF or Office files", () => {
    expect(isTextFile("plan.md", "")).toBe(true);
    expect(isTextFile("ema.glot", "")).toBe(true);
    expect(isTextFile("data", "application/json")).toBe(true);
    expect(isTextFile("report.pdf", "application/pdf")).toBe(false);
    expect(isTextFile("sheet.xlsx", "")).toBe(false);
  });
  it("counts listening time as m:ss", () => {
    expect(elapsed(0, 7_400)).toBe("0:07");
    expect(elapsed(0, 65_000)).toBe("1:05");
  });
});
