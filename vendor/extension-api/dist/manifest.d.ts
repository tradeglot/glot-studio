export declare const manifestSchema: Record<string, unknown>;
export declare const themeSchema: Record<string, unknown>;
export interface Contribution {
    id: string;
    title: string;
}
/** The parsed manifest. */
export interface Manifest {
    extension: {
        id: string;
        name: string;
        version: string;
        publisher: string;
        description: string;
        license: string;
        api: string;
        engine_protocol?: string;
        main?: string;
        homepage?: string;
    };
    permissions?: {
        chart?: {
            overlay?: boolean;
        };
        data?: {
            read?: ("candles" | "series" | "report")[];
        };
        editor?: {
            read?: boolean;
            propose?: boolean;
        };
        network?: string[];
    };
    contributes: {
        panels?: (Contribution & {
            location: "side" | "bottom";
        })[];
        commands?: (Contribution & {
            keybinding?: string;
        })[];
        chartOverlays?: Contribution[];
        reportSections?: Contribution[];
        themes?: (Contribution & {
            kind: "dark" | "light";
            path: string;
        })[];
    };
}
export type ManifestCheck = {
    ok: true;
    errors: [];
    manifest: Manifest;
} | {
    ok: false;
    errors: string[];
};
/** Checks an already parsed manifest. */
export declare function checkManifestData(data: unknown): ManifestCheck;
/** Checks the text of a glot-extension.toml file. */
export declare function checkManifest(tomlText: string): ManifestCheck;
/** WCAG contrast ratio of two `#rrggbb` colors, 1 to 21. */
export declare function contrast(a: string, b: string): number;
/** Checks a parsed theme file: known tokens, `#rrggbb` colors, and at least 4.5:1 between the
 * text and surface colors it sets. */
export declare function checkTheme(data: unknown): string[];
