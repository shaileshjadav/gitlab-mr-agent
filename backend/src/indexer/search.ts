import { ensurePayloadIndexes, qdrant } from "../store/qdrant.js";
import { embed } from "./embedder.js";

/** Query side of the same store — shares `embed` with the indexers so the vectors are comparable */
export async function search(
  collectionName: string,
  query: string,
  limit = 5,
  filter?: Record<string, unknown>,
) {
  const [vector] = await embed([query]);

  // Strict-mode collections (Qdrant Cloud) reject filters on unindexed fields
  if (filter) await ensurePayloadIndexes(collectionName);

  return qdrant.search(collectionName, {
    vector: vector!,
    limit,
    filter: filter as never,
    with_payload: true,
  });
}
