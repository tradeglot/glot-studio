// Editor shortcuts differ on macOS: Monaco moves to the end of the document with Cmd+Down
// there (Ctrl+End does nothing), and select all is Cmd+A. Specs use these instead of raw keys
// so the suite passes on Linux CI and on a Mac.
const mac = process.platform === "darwin";

/** Moves the editor cursor to the end of the document. */
export const DOC_END = mac ? "Meta+ArrowDown" : "Control+End";

/** Selects all text in the editor. */
export const SELECT_ALL = "ControlOrMeta+A";
