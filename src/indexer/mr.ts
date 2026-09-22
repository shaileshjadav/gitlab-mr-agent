import path from "node:path";
import {
  parseSource,
  toRecords,
  SOURCE_EXTS,
  type ParsedFile,
} from "./parser.js";
import { toChunks } from "./code.js";
import { indexChunks, type Chunk } from "./upsert.js";
import { qdrant, COLLECTION_NAME } from "../store/qdrant.js";

export type ChangedFileStatus = "added" | "modified" | "deleted" | "renamed";

export type ChangedFile = {
  fileName: string;
  previousFilePath: string | null;
  status: ChangedFileStatus;
  /** Raw file content at the MR head sha; null for a deleted file */
  content: string | null;
};

/** Only tree-sitter-javascript's grammar can parse this file into symbols */
export function isIndexableSource(fileName: string): boolean {
  return SOURCE_EXTS.has(path.extname(fileName));
}

/** Drops every chunk stored under this path, so a deleted or renamed-away file stops surfacing in search */
async function removePath(filePath: string): Promise<void> {
  await qdrant.delete(COLLECTION_NAME, {
    wait: true,
    filter: { must: [{ key: "path", match: { value: filePath } }] },
  });
}

/**
 * Keeps the review vector store in step with a merge request: re-embeds the current
 * content of every changed source file, and removes what a delete or rename left behind.
 * Reuses the same chunker the whole-repo indexer uses, so MR-time and repo-time records
 * are indistinguishable to search.
 */
export async function indexMergeRequestChanges(files: ChangedFile[]) {
  const removedPaths: string[] = [];
  const parsedFiles: ParsedFile[] = [];
  const skipped: string[] = [];

  for (const file of files) {
    if (file.status === "deleted") {
      removedPaths.push(file.fileName);
      continue;
    }

    if (
      file.status === "renamed" &&
      file.previousFilePath &&
      file.previousFilePath !== file.fileName
    ) {
      removedPaths.push(file.previousFilePath);
    }

    if (!isIndexableSource(file.fileName) || file.content === null) {
      skipped.push(file.fileName);
      continue;
    }

    parsedFiles.push(parseSource(file.fileName, file.content));
  }

  for (const filePath of removedPaths) await removePath(filePath);

  const chunks: Chunk[] = toRecords(parsedFiles).flatMap(toChunks);
  if (chunks.length > 0) await indexChunks(chunks, "mr chunks");

  return {
    indexedFiles: parsedFiles.length,
    indexedChunks: chunks.length,
    removedPaths,
    skippedFiles: skipped,
  };
}
