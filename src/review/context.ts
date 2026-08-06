import { search } from "../indexer/qdrant.js";

export interface SearchMatch {
  id: string | number;
  score: number;
  payload?: Record<string, unknown> | null;
}

export type RetrievedContext = {
  matches: SearchMatch[];
  /** false when the file had no wiki pages of its own and we fell back to a repo-wide search */
  scoped: boolean;
  /** The matches rendered for a prompt */
  text: string;
};

/**
 * Wiki pages for this exact file first. The path lives in `target_path`, and matching it
 * as `text` (not `value`) also reaches that file's `path::symbol` symbol_spotlight pages.
 * Only part of the repo has wiki pages, so fall back to an unfiltered search.
 */
export async function retrieveContext(
  fileName: string,
  query: string,
): Promise<RetrievedContext> {
  const filter = { must: [{ key: "target_path", match: { text: fileName } }] };

  const scoped = await search(query, 10, filter);
  const matches = scoped.length > 0 ? scoped : await search(query, 5);

  return {
    matches,
    scoped: scoped.length > 0,
    text: renderMatches(matches),
  };
}

function renderMatches(matches: SearchMatch[]): string {
  return matches
    .map((match, index) => {
      const payload = (match.payload ?? {}) as {
        target_path?: string;
        content?: string;
      };

      // The indexer stores one path field: `src/x/y.js` for a file page,
      // `src/x/y.js::someFunction` for a symbol page
      const [file, symbol] = (payload.target_path ?? "").split("::");

      return `
## Match ${index + 1}
Score: ${match.score.toFixed(3)}
File: ${file || "Unknown"}
Symbol: ${symbol ?? "Unknown"}

\`\`\`md
${payload.content ?? ""}
\`\`\`
`;
    })
    .join("\n");
}
