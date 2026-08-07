import { qdrant, COLLECTION_NAME } from "../store/qdrant.js";
import { embed } from "./embedder.js";

/** Query side of the same store — shares `embed` with the indexers so the vectors are comparable */
export async function search(
  query: string,
  limit = 5,
  filter?: Record<string, unknown>,
) {
  const [vector] = await embed([query]);

  return qdrant.search(COLLECTION_NAME, {
    vector: vector!,
    limit,
    filter: filter as never,
    with_payload: true,
  });
}
