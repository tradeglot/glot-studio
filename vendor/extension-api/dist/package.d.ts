import { type Manifest } from "./manifest.js";
export interface PackageCheck {
    ok: boolean;
    errors: string[];
    manifest?: Manifest;
}
export declare function checkPackage(dir: string): Promise<PackageCheck>;
