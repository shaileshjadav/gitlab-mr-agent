import { QdrantClient } from "@qdrant/js-client-rest";
import * as dotenv from "dotenv";
dotenv.config();

export const EMBED_DIMS = Number(process.env.EMBED_DIMS ?? 768);

export const qdrant = new QdrantClient({
  url: process.env.QDRANT_URL ?? "http://localhost:6333",
  apiKey: process.env.QDRANT_API_KEY,
  checkCompatibility: false,
});

// Payload fields we filter on. Qdrant Cloud runs collections in strict mode, which rejects
// a filter (search or delete) on any field without a payload index.
const PAYLOAD_INDEXES = [
  { field_name: "path", field_schema: "keyword" },
  { field_name: "page_type", field_schema: "keyword" },
  { field_name: "target_path", field_schema: "text" },
] as const;

const indexedCollections = new Set<string>();

// Creating an index that already exists is a no-op, so this is safe on old collections too
export async function ensurePayloadIndexes(name: string) {
  if (indexedCollections.has(name)) return;

  for (const index of PAYLOAD_INDEXES) {
    await qdrant.createPayloadIndex(name, { ...index, wait: true });
  }
  indexedCollections.add(name);
}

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
    await ensurePayloadIndexes(name);
    return;
  }

  await qdrant.createCollection(name, {
    vectors: { size, distance: "Cosine" },
  });
  await ensurePayloadIndexes(name);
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
    indexedCollections.delete(name);
    console.log(`collection "${name}" dropped`);
  }

  await qdrant.createCollection(name, {
    vectors: { size, distance: "Cosine" },
  });
  await ensurePayloadIndexes(name);
  console.log(`collection "${name}" created with ${size} dims`);
}
