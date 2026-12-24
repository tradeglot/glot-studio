export interface Disposable {
    dispose(): void;
}
/** Bars as the chart shows them. Times are Unix ms UTC; prices are numbers for computing
 * and drawing only. */
export interface Bar {
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume?: number;
}
/** A command handler. `args` is reserved for later versions and is null in 1.0. */
export type CommandHandler = (args?: unknown) => void | Promise<void>;
/** Renders a panel into a container inside the extension's sandbox. The Studio runs the
 * extension again in the panel's own frame and renders each time the panel is shown (spec §4.2). */
export interface PanelProvider {
    render(container: HTMLElement): void | Promise<void>;
}
/** What an overlay may draw on: a subset of CanvasRenderingContext2D. Drawing is recorded and
 * replayed on the chart, so properties can be set but not read back. */
export type OverlaySurface = Pick<CanvasRenderingContext2D, "beginPath" | "moveTo" | "lineTo" | "rect" | "fill" | "stroke" | "fillRect" | "fillText" | "save" | "restore" | "fillStyle" | "strokeStyle" | "lineWidth" | "globalAlpha" | "font">;
export interface OverlayFrame {
    surface: OverlaySurface;
    /** Bars currently visible, oldest first; empty without `data.read` "candles". `firstIndex` is
     * the index of the first visible bar in the series. */
    bars: Bar[];
    firstIndex: number;
    /** Chart scales: bar index to x pixel, price to y pixel. */
    x(barIndex: number): number;
    y(price: number): number;
    width: number;
    height: number;
    theme: "dark" | "light";
}
export interface ChartOverlay {
    /** Synchronous. Called when the view, the bars or the theme change. */
    draw(frame: OverlayFrame): void;
}
/** Declarative report blocks; the host renders them in the report's style. */
export type ReportBlock = {
    kind: "text";
    text: string;
} | {
    kind: "metric";
    label: string;
    value: string;
    hint?: string;
} | {
    kind: "table";
    columns: string[];
    rows: string[][];
};
export interface ReportSection {
    /** `report` is a glot-report 1.x document (see the glot-report-schema repository), or null
     * without `data.read` "report". */
    render(report: unknown): ReportBlock[] | Promise<ReportBlock[]>;
}
export interface ProposedEdit {
    /** Exact text that occurs once in the active file, and its replacement. */
    old: string;
    new: string;
    /** Shown to the user above the diff. */
    reason: string;
}
export interface ExtensionContext {
    readonly extension: {
        readonly id: string;
        readonly version: string;
    };
    /** Writes to the extension's output channel. */
    log(message: string): void;
    readonly commands: {
        register(id: string, handler: CommandHandler): Disposable;
    };
    readonly panels: {
        register(id: string, provider: PanelProvider): Disposable;
    };
    /** Needs `chart.overlay`. */
    readonly chart: {
        registerOverlay(id: string, overlay: ChartOverlay): Disposable;
    };
    readonly report: {
        registerSection(id: string, section: ReportSection): Disposable;
    };
    readonly data: {
        /** Needs `data.read` with "candles". Bars of the chart's current symbol and timeframe, oldest
         * first; `from` and `to` are inclusive open times in Unix ms. */
        candles(range?: {
            from?: number;
            to?: number;
        }): Promise<Bar[]>;
        /** Needs `data.read` with "series". Plotted values of the running script, by plot title; each
         * list has one value per bar of `candles()`, null where the script plotted nothing. */
        series(): Promise<Record<string, (number | null)[]>>;
    };
    readonly editor: {
        /** Needs `editor.read`. */
        activeText(): Promise<{
            path: string;
            text: string;
        } | null>;
        /** Needs `editor.propose`. The user sees a diff and accepts or rejects it. Rejects with an
         * error when `old` does not occur exactly once. */
        proposeEdit(edit: ProposedEdit): Promise<"accepted" | "rejected">;
    };
    /** Needs `network`; only the listed hosts, HTTPS only. Requests carry `Origin: null`, so the
     * host must allow any origin (CORS). */
    fetch(url: string, init?: RequestInit): Promise<Response>;
}
/** The namespaces an extension context has. Kept as data so tests can check that no trading,
 * account or deploy namespace is ever added. */
export declare const CONTEXT_MEMBERS: readonly ["extension", "log", "commands", "panels", "chart", "report", "data", "editor", "fetch"];
