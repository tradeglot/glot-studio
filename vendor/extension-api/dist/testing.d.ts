import type { Bar, ChartOverlay, CommandHandler, ExtensionContext, PanelProvider, ProposedEdit, ReportSection } from "./context.js";
import type { Manifest } from "./manifest.js";
export interface TestData {
    candles?: Bar[];
    series?: Record<string, (number | null)[]>;
    /** The active file, or null when none is open. */
    file?: {
        path: string;
        text: string;
    } | null;
    /** The user's answer to proposed edits; "accepted" by default. */
    answer?: "accepted" | "rejected";
    /** Answers `ctx.fetch` for hosts the manifest lists. */
    fetch?: (url: string, init?: RequestInit) => Response | Promise<Response>;
}
export interface TestHost {
    ctx: ExtensionContext;
    commands: Map<string, CommandHandler>;
    panels: Map<string, PanelProvider>;
    chartOverlays: Map<string, ChartOverlay>;
    reportSections: Map<string, ReportSection>;
    logs: string[];
    proposed: ProposedEdit[];
    /** Runs the overlay on the test candles, all visible, and returns what it drew. The bars are
     * empty without `data.read` "candles", as in the Studio. */
    drawOverlay(id: string, view?: Partial<OverlayView>): SurfaceOperation[];
    /** Renders a report section; `report` arrives as null without `data.read` "report". */
    renderReport(id: string, report: unknown): Promise<Awaited<ReturnType<ReportSection["render"]>>>;
}
export interface OverlayView {
    width: number;
    height: number;
    theme: "dark" | "light";
}
/** A method call as `[name, ...arguments]`, a property as `["=name", value]`. */
export type SurfaceOperation = [string, ...unknown[]];
/** A context for `manifest` (from `checkManifest`), answering from `data`. */
export declare function testHost(manifest: Manifest, data?: TestData): TestHost;
