// Line diff for AI edit review: the proposed file is split into hunks the user accepts or
// rejects one by one (design §4.6.4 "Accept / Reject per hunk").

export interface Hunk {
  /** 0-based index of the first replaced line in the old text. */
  oldStart: number;
  oldLines: string[];
  newLines: string[];
}

const CONTEXT_LIMIT = 4000; // lines per side; larger files fall back to one whole-file hunk

/** Hunks that turn `before` into `after` (longest common subsequence over lines). */
export function lineDiff(before: string, after: string): Hunk[] {
  const a = before.split("\n");
  const b = after.split("\n");
  if (before === after) return [];
  if (a.length > CONTEXT_LIMIT || b.length > CONTEXT_LIMIT) {
    return [{ oldStart: 0, oldLines: a, newLines: b }];
  }
  const lcs = table(a, b);
  const hunks: Hunk[] = [];
  let i = 0;
  let j = 0;
  let open: Hunk | null = null;
  const close = () => {
    if (open) hunks.push(open);
    open = null;
  };
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      close();
      i++;
      j++;
    } else if (j < b.length && (i === a.length || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) {
      open ??= { oldStart: i, oldLines: [], newLines: [] };
      open.newLines.push(b[j++]!);
    } else {
      open ??= { oldStart: i, oldLines: [], newLines: [] };
      open.oldLines.push(a[i++]!);
    }
  }
  close();
  return hunks;
}

/** lcs[i][j] = length of the LCS of a[i..] and b[j..]. */
function table(a: string[], b: string[]): number[][] {
  const t: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      t[i]![j] = a[i] === b[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
    }
  }
  return t;
}

/** Applies the chosen hunks (by index) to `before`; the others keep the old lines. */
export function applyHunks(before: string, hunks: Hunk[], chosen: ReadonlySet<number>): string {
  const a = before.split("\n");
  const out: string[] = [];
  let i = 0;
  hunks.forEach((hk, n) => {
    while (i < hk.oldStart) out.push(a[i++]!);
    out.push(...(chosen.has(n) ? hk.newLines : hk.oldLines));
    i += hk.oldLines.length;
  });
  while (i < a.length) out.push(a[i++]!);
  return out.join("\n");
}
