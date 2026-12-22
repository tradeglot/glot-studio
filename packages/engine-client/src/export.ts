// `convert/export`: Glot source to another platform's language, answered by the same conversion
// service as `convert/*`. The result carries the code and a report of every construct that is not
// exact on the target.
export type ExportTarget = "pine-v6" | "mql5" | "mql4";

export interface ExportParams {
  source: string;
  target: ExportTarget;
}

export interface ExportItem {
  /** 1-based Glot line; 0 is about the whole program. */
  line: number;
  code: string | null;
  /** `approx` can differ on the target, `none` left a TODO in the code, `note` changes nothing. */
  level: "approx" | "none" | "note";
  message: string;
}

export interface ExportResult {
  target: ExportTarget;
  code: string;
  exportId: string;
  summary: {
    statements: number;
    approx: number;
    none: number;
    /** False while a TODO stands in the code: the file does not run as written. */
    complete: boolean;
  };
  items: ExportItem[];
}

export interface ExportService {
  export(params: ExportParams): Promise<ExportResult>;
}
