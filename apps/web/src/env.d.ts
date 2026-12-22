declare const __STUDIO_VERSION__: string;
interface ImportMetaEnv {
  readonly VITE_ENGINE_URL?: string;
  readonly VITE_ENGINE?: string;
  readonly VITE_CONVERT_URL?: string;
}

declare module "monaco-esm/editor/editor.api.js" {
  export * from "monaco-editor";
}
declare module "monaco-esm/editor/editor.worker.js?worker" {
  const W: { new (): Worker };
  export default W;
}
declare module "monaco-esm/*";
