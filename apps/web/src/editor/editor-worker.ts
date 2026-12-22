// Monaco's base editor worker behind a file of our own. Importing the package file directly with
// `?worker` makes the Vite dev server pre-bundle it as a plain module without a default export,
// and `pnpm dev` then opens a blank page.
import "monaco-esm/editor/editor.worker.js";
