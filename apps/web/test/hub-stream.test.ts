import { describe, expect, it } from "vitest";
import { hubStream, progressOf } from "../src/trader/hub-stream";
import { progressText } from "../src/ui/assistant/progress";
import { Talk, type TalkProgress } from "../src/trader/talk";

const ndjson = (lines: unknown[], status = 200): Response =>
  new Response(lines.map((l) => JSON.stringify(l)).join("\n") + "\n", {
    status,
    headers: { "content-type": "application/x-ndjson" },
  });

describe("hub stream", () => {
  it("passes progress events, then returns the done result", async () => {
    const got: TalkProgress[] = [];
    let url = "";
    const fetcher = (async (u: string) => {
      url = u;
      return ndjson([
        { event: { stage: "reading", tools: ["get_quote"] } },
        { event: { stage: "writing", text: "Gold" } },
        { event: { stage: "nonsense" } },
        { done: { ok: true, result: { content: [] } } },
      ]);
    }) as unknown as typeof fetch;
    const out = await hubStream("assistant_chat", {}, (e) => got.push(e), fetcher);
    expect(url).toBe("/api/account/hub/assistant_chat?stream=1");
    expect(out).toEqual({ content: [] });
    expect(got).toEqual([
      { stage: "reading", tools: ["get_quote"] },
      { stage: "writing", text: "Gold" },
    ]);
  });

  it("a failed done line throws with the hub's status; plain JSON is read as the plain call", async () => {
    const fail = (async () =>
      ndjson([
        { done: { ok: false, status: 404, error: "unknown_tool" } },
      ])) as unknown as typeof fetch;
    await expect(hubStream("assistant_chat", {}, () => {}, fail)).rejects.toMatchObject({
      status: 404,
    });
    const plain = (async () =>
      Response.json({ content: [{ type: "text", text: "{}" }] })) as unknown as typeof fetch;
    expect(await hubStream("assistant_chat", {}, () => {}, plain)).toEqual({
      content: [{ type: "text", text: "{}" }],
    });
    const bad = (async () =>
      Response.json({ error: "too_many_calls" }, { status: 429 })) as unknown as typeof fetch;
    await expect(hubStream("assistant_chat", {}, () => {}, bad)).rejects.toMatchObject({
      status: 429,
    });
  });

  it("progressOf ignores lines without a known stage", () => {
    expect(progressOf({ done: {} })).toBeNull();
    expect(progressOf({ event: { stage: "thinking" } })).toEqual({ stage: "thinking" });
  });

  it("progress text: tools in words, then the text so far", () => {
    expect(progressText({ stage: "reading", tools: ["get_quote", "get_news"] })).toBe(
      "Looking at the price, news…",
    );
    expect(progressText({ stage: "reading" })).toBe("Getting market data…");
    expect(progressText({ stage: "thinking" })).toBe("Thinking…");
    expect(progressText({ stage: "writing", text: "Gold is" })).toBe("Gold is");
  });

  it("Talk passes the hub's progress to its listeners during ask", async () => {
    const talk = new Talk(() => async (_tool, _args, onEvent) => {
      onEvent?.({ stage: "thinking" });
      const body = { text: "ok", cards: [] };
      return { content: [{ type: "text", text: JSON.stringify(body) }], structuredContent: body };
    });
    const seen: string[] = [];
    const off = talk.onProgress((e) => seen.push(e.stage));
    const ctx = { symbol: null, venue: "paper", positions: [], balance: null, riskPct: null };
    expect((await talk.ask("hi", ctx, "en-US")).ok).toBe(true);
    off();
    await talk.ask("again", ctx, "en-US");
    expect(seen).toEqual(["thinking"]);
  });
});
