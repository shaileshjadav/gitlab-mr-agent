import {
  qdrant,
  ensureCollection,
  recreateCollection,
  EMBED_DIMS,
} from "../store/qdrant.js";
import { embed } from "./embedder.js";
import { BATCH_SIZE } from "../config/constant.js";

export type Chunk = {
  /** Already hashed into Qdrant's id shape — see `pointId` */
  id: string;
  /** The text that actually gets embedded */
  text: string;
  payload: Record<string, unknown>;
};

/**
 * Embed and upsert in batches. Every indexer funnels through here, so they all share one
 * collection, one batch size, and one progress format — the per-source logic stays in its own file.
 */
export type IndexOptions = {
  /** Drop the collection first, so it ends up holding only this run's chunks */
  reset?: boolean;
  /** Qdrant collection to write into; defaults to `COLLECTION_NAME` */
  collectionName?: string;
};

export async function indexChunks(
  chunks: Chunk[],
  label = "chunks",
  { reset = false, collectionName }: IndexOptions = {},
): Promise<void> {
  if (!collectionName) throw new Error("collection name is required");
  if (!EMBED_DIMS) throw new Error("vector size is required");

  if (reset) await recreateCollection(collectionName, EMBED_DIMS);
  else await ensureCollection(collectionName, EMBED_DIMS);

  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const vectors = await embed(batch.map((c) => c.text));

    await qdrant.upsert(collectionName, {
      wait: true,
      points: batch.map((chunk, j) => ({
        id: chunk.id,
        vector: vectors[j]!,
        payload: chunk.payload,
      })),
    });

    console.log(
      `upserted ${Math.min(i + BATCH_SIZE, chunks.length)}/${chunks.length} ${label}`,
    );
  }

  const info = await qdrant.getCollection(collectionName);
  console.log(`done, "${collectionName}" holds ${info.points_count} points`);
}
