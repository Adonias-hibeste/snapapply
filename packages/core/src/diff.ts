// Word-level diff between a passage and its AI edit, as a list of changes the user can accept or
// reject one by one. Offsets are into the original string, so the editor can map them to
// positions in the document.

export interface Change {
  /** Start and end of the replaced text in the original (equal for a pure insertion). */
  from: number;
  to: number;
  /** The text that replaces it (empty for a pure deletion). */
  insert: string;
}

/** Words, spaces and punctuation as separate tokens, so "app." to "app in Flutter." only adds. */
const tokens = (text: string): string[] =>
  text.match(/\s+|[\p{L}\p{N}'’_-]+|[^\s\p{L}\p{N}'’_-]/gu) ?? [];

/** Longest common subsequence over tokens; fine for passages of a few thousand characters. */
export function diffText(before: string, after: string): Change[] {
  if (before === after) return [];
  const a = tokens(before);
  const b = tokens(after);
  const n = a.length;
  const m = b.length;
  // lcs[i][j]: common tokens of a[i..] and b[j..], in one flat array.
  const lcs = new Uint32Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[at(i, j)] =
        a[i] === b[j]
          ? (lcs[at(i + 1, j + 1)] ?? 0) + 1
          : Math.max(lcs[at(i + 1, j)] ?? 0, lcs[at(i, j + 1)] ?? 0);
    }
  }

  const changes: Change[] = [];
  let i = 0;
  let j = 0;
  let offset = 0;
  let open: Change | null = null;
  const close = () => {
    if (open) changes.push(open);
    open = null;
  };
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      close();
      offset += a[i]?.length ?? 0;
      i++;
      j++;
    } else if (j < m && (i === n || (lcs[at(i, j + 1)] ?? 0) >= (lcs[at(i + 1, j)] ?? 0))) {
      open ??= { from: offset, to: offset, insert: "" };
      open.insert += b[j] ?? "";
      j++;
    } else {
      open ??= { from: offset, to: offset, insert: "" };
      offset += a[i]?.length ?? 0;
      open.to = offset;
      i++;
    }
  }
  close();
  return mergeNearby(changes, before);
}

/**
 * Changes separated by a single space read as one edit ("quick brown" to "slow red"), so they
 * are joined: fewer, more meaningful accept/reject decisions.
 */
function mergeNearby(changes: Change[], before: string): Change[] {
  const out: Change[] = [];
  for (const c of changes) {
    const last = out.at(-1);
    const gap = last ? before.slice(last.to, c.from) : null;
    if (last && gap !== null && /^\s$/.test(gap)) {
      last.insert += gap + c.insert;
      last.to = c.to;
    } else {
      out.push({ ...c });
    }
  }
  return out;
}

/** The original with only the chosen changes applied (indexes into `changes`). */
export function applyChanges(before: string, changes: Change[], accepted: Set<number>): string {
  let text = before;
  // From the end, so earlier offsets stay valid.
  for (let k = changes.length - 1; k >= 0; k--) {
    const c = changes[k];
    if (!c || !accepted.has(k)) continue;
    text = text.slice(0, c.from) + c.insert + text.slice(c.to);
  }
  return text;
}
