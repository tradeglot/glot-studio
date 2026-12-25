// OpenAI (Responses API) and DeepSeek (OpenAI-compatible Chat Completions) with the user's own
// key. The tool loop keeps Anthropic-shaped blocks; these functions translate both ways.
import { parseArgs, requestJson } from "./http";
import type { AiProvider, Block, Msg, Turn } from "./provider";
import type { ToolDef } from "./tools";

type Use = { type: "tool_use"; id: string; name: string; input: Record<string, unknown> };
type Result = { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };

const texts = (m: Msg) =>
  m.content
    .filter((b): b is { type: "text"; text: string } => b.type === "text")
    .map((b) => b.text)
    .join("\n");

// ---- OpenAI Responses API ----

export function responsesInput(messages: Msg[]): unknown[] {
  const out: unknown[] = [];
  for (const m of messages) {
    const text = texts(m);
    if (m.role === "user") {
      for (const b of m.content)
        if (b.type === "tool_result") {
          const r = b as Result;
          out.push({ type: "function_call_output", call_id: r.tool_use_id, output: r.content });
        }
      if (text) out.push({ role: "user", content: text });
      continue;
    }
    for (const b of m.content) {
      if (b.type === "openai_item") out.push((b as unknown as { item: unknown }).item);
      else if (b.type === "text")
        out.push({ role: "assistant", content: (b as { text: string }).text });
      else if (b.type === "tool_use") {
        const u = b as Use;
        out.push({
          type: "function_call",
          call_id: u.id,
          name: u.name,
          arguments: JSON.stringify(u.input),
        });
      }
    }
  }
  return out;
}

interface ResponsesOutput {
  model: string;
  incomplete_details?: { reason?: string } | null;
  output: {
    type: string;
    content?: { type: string; text?: string; refusal?: string }[];
    call_id?: string;
    name?: string;
    arguments?: string;
  }[];
}

export function responsesTurn(r: ResponsesOutput): Turn {
  const content: Block[] = [];
  let refusal = false;
  for (const item of r.output) {
    if (item.type === "reasoning") content.push({ type: "openai_item", item });
    else if (item.type === "message")
      for (const c of item.content ?? []) {
        if (c.type === "output_text" && c.text) content.push({ type: "text", text: c.text });
        if (c.type === "refusal") refusal = true;
      }
    else if (item.type === "function_call")
      content.push({
        type: "tool_use",
        id: item.call_id!,
        name: item.name!,
        input: parseArgs(item.arguments),
      });
  }
  const tool = content.some((b) => b.type === "tool_use");
  return {
    content,
    stopReason: refusal
      ? "refusal"
      : r.incomplete_details?.reason === "max_output_tokens"
        ? "max_tokens"
        : tool
          ? "tool_use"
          : "end_turn",
    model: r.model,
  };
}

export class OpenAIProvider implements AiProvider {
  readonly label = "OpenAI";
  constructor(
    private readonly apiKey: string,
    readonly model: string,
  ) {}

  async send(system: string, messages: Msg[], tools: ToolDef[], signal: AbortSignal) {
    const r = await requestJson<ResponsesOutput>({
      provider: "openai",
      base: "https://api.openai.com/v1",
      path: "/responses",
      headers: { authorization: `Bearer ${this.apiKey}` },
      relay: true,
      signal,
      body: {
        model: this.model,
        instructions: system,
        input: responsesInput(messages),
        tools: tools.map((t) => ({
          type: "function",
          name: t.name,
          description: t.description,
          parameters: t.input_schema,
        })),
        store: false,
        include: ["reasoning.encrypted_content"],
      },
    });
    return responsesTurn(r);
  }
}

// ---- Chat Completions (DeepSeek) ----

export function chatMessages(system: string, messages: Msg[]): unknown[] {
  const out: unknown[] = [{ role: "system", content: system }];
  for (const m of messages) {
    const text = texts(m);
    if (m.role === "user") {
      for (const b of m.content)
        if (b.type === "tool_result") {
          const r = b as Result;
          out.push({ role: "tool", tool_call_id: r.tool_use_id, content: r.content });
        }
      if (text) out.push({ role: "user", content: text });
      continue;
    }
    const uses = m.content.filter((b): b is Use => b.type === "tool_use");
    const reasoning = m.content.find((b) => b.type === "reasoning") as { text: string } | undefined;
    out.push({
      role: "assistant",
      content: text || null,
      ...(reasoning ? { reasoning_content: reasoning.text } : {}),
      ...(uses.length
        ? {
            tool_calls: uses.map((u) => ({
              id: u.id,
              type: "function",
              function: { name: u.name, arguments: JSON.stringify(u.input) },
            })),
          }
        : {}),
    });
  }
  return out;
}

export interface ChatOutput {
  model: string;
  choices: {
    finish_reason: string;
    message: {
      content: string | null;
      reasoning_content?: string | null;
      tool_calls?: { id: string; function: { name: string; arguments: string } }[];
    };
  }[];
}

export function chatTurn(r: ChatOutput): Turn {
  const c = r.choices[0];
  const content: Block[] = [];
  if (c?.message.reasoning_content)
    content.push({ type: "reasoning", text: c.message.reasoning_content });
  if (c?.message.content) content.push({ type: "text", text: c.message.content });
  for (const t of c?.message.tool_calls ?? [])
    content.push({
      type: "tool_use",
      id: t.id,
      name: t.function.name,
      input: parseArgs(t.function.arguments),
    });
  const tool = content.some((b) => b.type === "tool_use");
  const stop =
    c?.finish_reason === "length"
      ? "max_tokens"
      : tool
        ? "tool_use"
        : c?.finish_reason === "content_filter"
          ? "refusal"
          : "end_turn";
  return { content, stopReason: stop, model: r.model };
}

export class DeepSeekProvider implements AiProvider {
  readonly label = "DeepSeek";
  constructor(
    private readonly apiKey: string,
    readonly model: string,
  ) {}

  async send(system: string, messages: Msg[], tools: ToolDef[], signal: AbortSignal) {
    const r = await requestJson<ChatOutput>({
      provider: "deepseek",
      base: "https://api.deepseek.com",
      path: "/chat/completions",
      headers: { authorization: `Bearer ${this.apiKey}` },
      relay: true,
      signal,
      body: {
        model: this.model,
        messages: chatMessages(system, messages),
        tools: tools.map((t) => ({
          type: "function",
          function: { name: t.name, description: t.description, parameters: t.input_schema },
        })),
      },
    });
    return chatTurn(r);
  }
}
