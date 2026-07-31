import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import path from "node:path";
import OpenAI from "openai";
import { qdrant, ensureCollection, COLLECTION_NAME, EMBED_DIMS } from "../store/qdrant.js";

const WIKI_PATH = path.resolve(process.cwd(), "repo/upmsvc/wiki-export/wiki_pages.json");
const EMBED_MODEL = process.env.EMBED_MODEL ?? "nomic-embed-text";
const CHUNK_SIZE = 2000;   // characters, roughly 500 tokens
const CHUNK_OVERLAP = 200;
const BATCH_SIZE = 16;

const embedder = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY ?? "ollama",
    baseURL: process.env.EMBED_BASE_URL ?? "http://localhost:11434/v1",
});

type WikiPage = {
    page_id: string;
    page_type: string;
    title: string;
    content: string;
    target_path: string | null;
    parent_page_id: string | null;
    display_order: number | null;
    section_number: string | null;
    structural_key: string | null;
};

type Chunk = {
    id: string;
    text: string;
    payload: Record<string, unknown>;
};

// Qdrant only accepts uint or UUID ids, so hash the natural key into UUID shape
function pointId(key: string) {
    const h = createHash("md5").update(key).digest("hex");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Split on markdown headings first so a chunk stays inside one section, then
// hard-split anything still too long with a bit of overlap for context bleed
function splitContent(content: string): string[] {
    const sections = content.split(/\n(?=#{1,6}\s)/g);
    const chunks: string[] = [];

    for (const section of sections) {
        const text = section.trim();
        if (!text) continue;

        if (text.length <= CHUNK_SIZE) {
            chunks.push(text);
            continue;
        }

        for (let start = 0; start < text.length; start += CHUNK_SIZE - CHUNK_OVERLAP) {
            const slice = text.slice(start, start + CHUNK_SIZE).trim();
            if (slice) chunks.push(slice);
        }
    }

    return chunks;
}

function toChunks(page: WikiPage): Chunk[] {
    const parts = splitContent(page.content ?? "");

    return parts.map((text, index) => ({
        id: pointId(`${page.page_id}#${index}`),
        // prefix the title so a chunk carries its topic into the embedding
        text: `${page.title}\n\n${text}`,
        payload: {
            page_id: page.page_id,
            page_type: page.page_type,
            title: page.title,
            target_path: page.target_path,
            parent_page_id: page.parent_page_id,
            display_order: page.display_order,
            section_number: page.section_number,
            structural_key: page.structural_key,
            layer: page.structural_key?.startsWith("layer:")
                ? page.structural_key.slice("layer:".length)
                : null,
            chunk_index: index,
            chunk_count: parts.length,
            content: text,
        },
    }));
}

async function embed(texts: string[]): Promise<number[][]> {
    // "float" is required: Ollama's base64 payload decodes to the wrong length in the OpenAI SDK
    const res = await embedder.embeddings.create({
        model: EMBED_MODEL,
        input: texts,
        encoding_format: "float",
    });
    return res.data.map((d) => d.embedding as number[]);
}

export async function indexWikiPages(filePath: string = WIKI_PATH) {
    const raw = await readFile(filePath, "utf8");
    const pages: WikiPage[] = JSON.parse(raw).pages ?? [];

    const chunks = pages.flatMap(toChunks);
    console.log(`${pages.length} pages -> ${chunks.length} chunks`);

    await ensureCollection(COLLECTION_NAME, EMBED_DIMS);

    for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
        const batch = chunks.slice(i, i + BATCH_SIZE);
        const vectors = await embed(batch.map((c) => c.text));

        await qdrant.upsert(COLLECTION_NAME, {
            wait: true,
            points: batch.map((chunk, j) => ({
                id: chunk.id,
                vector: vectors[j]!,
                payload: chunk.payload,
            })),
        });

        console.log(`upserted ${Math.min(i + BATCH_SIZE, chunks.length)}/${chunks.length}`);
    }

    const info = await qdrant.getCollection(COLLECTION_NAME);
    console.log(`done, "${COLLECTION_NAME}" holds ${info.points_count} points`);
}

// `npm run index` runs this file directly
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
    await indexWikiPages();
}

// Query side of the same store, so search uses the identical model and payload shape
export async function search(query: string, limit = 5, filter?: Record<string, unknown>) {
    const [vector] = await embed([query]);

    return qdrant.search(COLLECTION_NAME, {
        vector: vector!,
        limit,
        filter: filter as never,
        with_payload: true,
    });
}