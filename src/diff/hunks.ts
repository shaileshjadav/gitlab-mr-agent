import type { Chunk, File } from "parse-diff";

// Machine-generated files carry no review signal but dominate the byte count
const SKIP_PATTERNS = [
  /(^|\/)package-lock\.json$/,
  /(^|\/)yarn\.lock$/,
  /(^|\/)pnpm-lock\.yaml$/,
  /\.min\.(js|css)$/,
  /(^|\/)(dist|build)\//,
];

const DIFF_CHAR_BUDGET = 24_000; // ~6k tokens of diff per call

/** The post-image path, falling back to the pre-image for deletions; "" when neither side is a real file */
export function fileNameOf(file: File): string {
  const name = file.to && file.to !== "/dev/null" ? file.to : (file.from ?? "");
  return name === "/dev/null" ? "" : name;
}

export function isGenerated(fileName: string): boolean {
  return SKIP_PATTERNS.some((re) => re.test(fileName));
}

export function statusOf(file: File): "added" | "deleted" | "modified" {
  return file.new ? "added" : file.deleted ? "deleted" : "modified";
}

/** Changed lines only, markers stripped — the text to embed when retrieving context for a file */
export function buildDiffQuery(chunks: Chunk[]): string {
  return chunks
    .flatMap((chunk) => chunk.changes)
    .filter((change) => change.type === "add" || change.type === "del")
    .map((change) => change.content.replace(/^[-+]/, "").trim())
    .filter(Boolean)
    .join("\n");
}

/** The real diff text for one hunk, markers intact — unlike buildDiffQuery, which strips them for embedding */
function renderHunk(chunk: Chunk): string {
  return [chunk.content, ...chunk.changes.map((c) => c.content)].join("\n");
}

/** Whole hunks grouped under the budget, cutting mid-hunk only when one hunk is itself too big */
export function diffParts(chunks: Chunk[]): string[] {
  const parts: string[] = [];
  let current: string[] = [];
  let size = 0;

  const flush = () => {
    if (current.length === 0) return;
    parts.push(current.join("\n"));
    current = [];
    size = 0;
  };

  for (const chunk of chunks) {
    const text = renderHunk(chunk);

    if (text.length > DIFF_CHAR_BUDGET) {
      flush();
      for (let i = 0; i < text.length; i += DIFF_CHAR_BUDGET) {
        parts.push(text.slice(i, i + DIFF_CHAR_BUDGET));
      }
      continue;
    }

    if (size + text.length > DIFF_CHAR_BUDGET) flush();
    current.push(text);
    size += text.length;
  }
  flush();

  return parts;
}
