import path from "node:path";
import {
  parseSource,
  toChunks,
  type ParsedFile,
} from "./parser.js";
import { SOURCE_EXTS } from "../config/constant.js";
import { indexChunks } from "./upsert.js";
import { ensurePayloadIndexes, qdrant } from "../store/qdrant.js";

export type ChangedFileStatus = "added" | "modified" | "deleted" | "renamed";

export type ChangedFile = {
  fileName: string;
  previousFilePath: string | null;
  status: ChangedFileStatus;
  /** Raw file content at the MR head sha; null for a deleted file */
  content: string | null;
};

/** A file one of the installed tree-sitter grammars can parse into symbols */
export function isIndexableSource(fileName: string): boolean {
  return SOURCE_EXTS.has(path.extname(fileName));
}

/** Drops every chunk stored under this path, so a deleted or renamed-away file stops surfacing in search */
async function removePath(
  collectionName: string,
  filePath: string,
): Promise<void> {
  // A repo's first MR can arrive before its collection exists — nothing to remove then
  const exists = await qdrant.collectionExists(collectionName);
  if (!exists.exists) return;

  // Collections made before payload indexes existed lack the "path" index the filter needs
  await ensurePayloadIndexes(collectionName);
  await qdrant.delete(collectionName, {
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
export async function indexMergeRequestChanges(
  files: ChangedFile[],
  collectionName: string,
) {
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

  // Chunk ids carry the start line, so an edited file's old chunks would not be overwritten
  // by the new ones — clear every re-indexed path too, not just deleted and renamed ones
  const stalePaths = [...removedPaths, ...parsedFiles.map((f) => f.path)];
  for (const filePath of stalePaths)
    await removePath(collectionName, filePath);

  const chunks = toChunks(parsedFiles);
  if (chunks.length > 0)
    await indexChunks(chunks, "mr chunks", { collectionName });

  return {
    indexedFiles: parsedFiles.length,
    indexedChunks: chunks.length,
    removedPaths,
    skippedFiles: skipped,
  };
}
