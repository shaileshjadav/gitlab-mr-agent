import { QdrantClient } from "@qdrant/js-client-rest";
import * as dotenv from "dotenv";
dotenv.config();

export const COLLECTION_NAME = process.env.QDRANT_COLLECTION ?? "upmsvc";
export const EMBED_DIMS = Number(process.env.EMBED_DIMS ?? 768);

export const qdrant = new QdrantClient({
    url: process.env.QDRANT_URL ?? "http://localhost:6333",
    apiKey: process.env.QDRANT_API_KEY,
    checkCompatibility: false,
});

// Creates the collection if it is not there yet, so callers can run this on every boot
export async function ensureCollection(
    name: string = COLLECTION_NAME,
    size: number = EMBED_DIMS
) {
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