import { QdrantClient } from "@qdrant/js-client-rest";
import * as dotenv from "dotenv";
dotenv.config();

export const EMBED_DIMS = Number(process.env.EMBED_DIMS ?? 768);

export const qdrant = new QdrantClient({
  url: process.env.QDRANT_URL ?? "http://localhost:6333",
  apiKey: process.env.QDRANT_API_KEY,
  checkCompatibility: false,
});

// Creates the collection if it is not there yet, so callers can run this on every boot
export async function ensureCollection(
  name: string,
  size: number = EMBED_DIMS,
) {
  if (!name) throw new Error("collection name is required");
  if (!size) throw new Error("vector size is required");

  const exists = await qdrant.collectionExists(name);
  if (exists.exists) {
    console.log(`collection "${name}" already exists`);
    return;
  }

  await qdrant.createCollection(name, {
    vectors: { size, distance: "Cosine" },
  });
  console.log(`collection "${name}" created with ${size} dims`);
}

// Drops the collection and makes it again, so a run starts from empty. Points are keyed by a
// hash of their natural key, so re-indexing overwrites its own but never removes what another
// source left behind — this is the only way to get a single-source collection.
export async function recreateCollection(
  name: string,
  size: number = EMBED_DIMS,
) {
  if (!name) throw new Error("collection name is required");
  if (!size) throw new Error("vector size is required");

  const exists = await qdrant.collectionExists(name);
  if (exists.exists) {
    await qdrant.deleteCollection(name);
    console.log(`collection "${name}" dropped`);
  }

  await qdrant.createCollection(name, {
    vectors: { size, distance: "Cosine" },
  });
  console.log(`collection "${name}" created with ${size} dims`);
}
