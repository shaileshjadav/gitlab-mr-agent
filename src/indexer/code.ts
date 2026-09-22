import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { pointId, splitCode } from "./chunk.js";
import { indexChunks, type Chunk, type IndexOptions } from "./upsert.js";
import type { CodeSymbol } from "./parser.js";

const SYMBOLS_PATH = path.resolve(process.cwd(), ".index/symbols.json");

type SymbolFile = {
  repo?: string;
  root?: string;
  records?: CodeSymbol[];
};

/** `path::symbol` for a declaration, the bare path for a module record */
function targetPathOf(record: CodeSymbol): string {
  return record.symbol ? `${record.path}::${record.symbol}` : record.path;
}

/**
 * A short identity block prepended to every chunk. Without it a chunk cut out of the middle
 * of a long function embeds as anonymous code, and the file and symbol it came from — the
 * part a reviewer actually searches by — never reaches the vector.
 */
function header(record: CodeSymbol, targetPath: string): string {
  const shape = [
    record.is_async ? "async" : null,
    record.kind,
    record.symbol ? `(${record.params.join(", ")})` : null,
    record.exported ? "[exported]" : null,
  ]
    .filter(Boolean)
    .join(" ");

  return [targetPath, shape, record.jsdoc].filter(Boolean).join("\n");
}

export function toChunks(record: CodeSymbol): Chunk[] {
  const targetPath = targetPathOf(record);
  const parts = splitCode(record.content);
  const prefix = header(record, targetPath);

  return parts.map((text, index) => ({
    id: pointId(`${record.id}#${index}`),
    text: `${prefix}\n\n${text}`,
    payload: {
      // The key the review filter in review/context.ts matches on, so keep it in the payload
      // even though `path` and `symbol` are also stored separately
      target_path: targetPath,
      page_type: record.kind === "module" ? "code_module" : "code_symbol",
      title: record.symbol ?? record.path,
      path: record.path,
      symbol: record.symbol,
      kind: record.kind,
      container: record.container,
      exported: record.exported,
      is_async: record.is_async,
      params: record.params,
      signature: record.signature,
      jsdoc: record.jsdoc,
      start_line: record.start_line,
      end_line: record.end_line,
      loc: record.loc,
      language: "javascript",
      chunk_index: index,
      chunk_count: parts.length,
      content: text,
    },
  }));
}

export async function indexCodeSymbols(
  filePath: string = SYMBOLS_PATH,
  options: IndexOptions = {},
) {
  const raw = await readFile(filePath, "utf8").catch(() => null);
  if (raw === null) {
    throw new Error(
      `${path.relative(process.cwd(), filePath)} not found — run \`npm run parse\` first`,
    );
  }

  const { records = [] }: SymbolFile = JSON.parse(raw);
  if (records.length === 0) {
    throw new Error(
      `no records in ${path.relative(process.cwd(), filePath)} — run \`npm run parse\` first`,
    );
  }

  const chunks = records.flatMap(toChunks);

  // const byKind: Record<string, number> = {};

  // for (const r of records) byKind[r.kind] = (byKind[r.kind] ?? 0) + 1;

  // console.log(
  //   `${records.length} records -> ${chunks.length} chunks ` +
  //     `(${Object.entries(byKind)
  //       .sort((a, b) => b[1] - a[1])
  //       .map(([k, v]) => `${k} ${v}`)
  //       .join(", ")})`,
  // );

  await indexChunks(chunks, "code chunks", options);
}

// `npm run index:code` runs this file directly; add `-- --reset` to rebuild from empty
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await indexCodeSymbols(SYMBOLS_PATH, {
    reset: process.argv.includes("--reset"),
  });
}

