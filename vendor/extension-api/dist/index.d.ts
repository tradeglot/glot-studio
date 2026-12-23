export * from "./context.js";
export * from "./limits.js";
import type { ExtensionContext } from "./context.js";
export declare const API_VERSION = "1.0";
export interface Extension {
    activate(ctx: ExtensionContext): void | Promise<void>;
    /** Called when the user turns the extension off or removes it; it has one second to finish.
     * Not called when the page closes. */
    deactivate?(): void | Promise<void>;
}
/** Gives an extension module the right shape: `export default defineExtension({ activate })`. */
export declare function defineExtension(extension: Extension): Extension;
