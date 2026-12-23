/** The interface colors a theme file may set (spec §5). Buy, sell, paper and real-money colors
 * are not among them, so a theme can never make a sell look like a buy. */
export declare const THEME_TOKENS: readonly ["bg", "surface", "surface2", "border", "text", "muted", "accent"];
export type ThemeToken = (typeof THEME_TOKENS)[number];
export type ThemeFile = Partial<Record<ThemeToken, string>>;
/** What the host cuts off or refuses (spec §4.3). */
export declare const LIMITS: {
    /** Time for `activate`, a report section or an overlay to answer. Commands have no limit. */
    readonly answerMs: 5000;
    /** Time `deactivate` has before the sandbox is removed. */
    readonly deactivateMs: 1000;
    /** Canvas operations recorded per overlay and draw; later ones are dropped. */
    readonly overlayOperations: 5000;
    /** Blocks shown per report section, and rows shown per table block. */
    readonly reportBlocks: 50;
    readonly tableRows: 200;
    /** Characters kept of one log message. */
    readonly logCharacters: 2000;
    /** Bytes of one package file. */
    readonly fileBytes: number;
};
