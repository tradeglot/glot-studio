// `convert/*` client. The converter is not in the WASM engine: in the browser,
// convert requests go to the conversion service over HTTPS with the same request and result
// bodies (Engine Protocol §2). One JSON-RPC request per HTTP POST.
import {
  ErrorCode,
  type ConvertLanguage,
  type ConvertParams,
  type ConvertResult,
} from "./protocol";
import { EngineError } from "./client";
import type { ExportParams, ExportResult, ExportService } from "./export";

export interface ConvertService {
  convert(language: ConvertLanguage, params: ConvertParams): Promise<ConvertResult>;
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

export class HttpConvertService implements ConvertService, ExportService {
  private nextId = 1;

  constructor(
    private readonly endpoint: string,
    private readonly fetcher: Fetch = (i, init) => fetch(i, init),
  ) {}

  convert(language: ConvertLanguage, params: ConvertParams): Promise<ConvertResult> {
    return this.call(`convert/${language}`, params);
  }

  export(params: ExportParams): Promise<ExportResult> {
    return this.call("convert/export", params);
  }

  private async call<R>(method: string, params: ConvertParams | ExportParams): Promise<R> {
    const body = { jsonrpc: "2.0", id: this.nextId++, method, params };
    let res: Response;
    try {
      res = await this.fetcher(this.endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (e) {
      throw unreachable(method, e instanceof Error ? e.message : String(e));
    }
    if (!res.ok) throw unreachable(method, `HTTP ${res.status}`);
    const reply = (await res.json()) as {
      result?: R;
      error?: { code: number; message: string; data?: { glt?: string } };
    };
    if (reply.error) throw new EngineError(method, reply.error);
    if (!reply.result) throw unreachable(method, "empty reply");
    return reply.result;
  }
}

function unreachable(method: string, reason: string): EngineError {
  return new EngineError(method, {
    code: ErrorCode.NotSupportedHere,
    message: `conversion service unavailable (${reason})`,
  });
}
