import { createHash } from "node:crypto";

export const CHUNK_SIZE = 2000; // characters, roughly 500 tokens
export const CHUNK_OVERLAP = 200;

// Qdrant only accepts uint or UUID ids, so hash the natural key into UUID shape
export function pointId(key: string): string {
  const h = createHash("md5").update(key).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function hardSplit(text: string, size: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

/**
 * Split code on line boundaries, so a chunk never cuts mid-statement the way a blind
 * character slice would. Each chunk after the first repeats the tail of the previous one,
 * to keep a declaration that straddles the boundary readable from either side.
 */
export function splitCode(
  content: string,
  size = CHUNK_SIZE,
  overlap = CHUNK_OVERLAP,
): string[] {
  const text = content.trim();
  if (!text) return [];
  if (text.length <= size) return [text];

  // A generated or minified line can blow the budget on its own, so cut those first
  const lines = text
    .split(/\r?\n/)
    .flatMap((line) => (line.length <= size ? [line] : hardSplit(line, size)));

  const chunks: string[] = [];
  let current: string[] = [];
  let length = 0;

  const flush = () => {
    if (current.length === 0) return;
    chunks.push(current.join("\n"));

    // Carry back whole lines up to the overlap budget. Stop at index 1, never 0: carrying the
    // entire buffer would re-emit it unchanged on the next flush and never make progress.
    const tail: string[] = [];
    let carried = 0;
    for (let i = current.length - 1; i >= 1; i--) {
      const next = carried + current[i]!.length + 1;
      if (next > overlap) break;
      tail.unshift(current[i]!);
      carried = next;
    }
    current = tail;
    length = carried;
  };

  for (const line of lines) {
    if (length + line.length + 1 > size && current.length > 0) {
      flush();
      // The carried overlap can leave too little room for a long line. Overshooting the budget
      // would push the chunk past the embedding window, so drop the overlap instead.
      if (length + line.length + 1 > size) {
        current = [];
        length = 0;
      }
    }
    current.push(line);
    length += line.length + 1;
  }
  if (current.length > 0) chunks.push(current.join("\n"));

  return chunks.map((c) => c.trim()).filter(Boolean);
}
