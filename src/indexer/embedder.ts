import OpenAI from "openai";
import * as dotenv from "dotenv";

dotenv.config();

const EMBED_MODEL = process.env.EMBED_MODEL ?? "nomic-embed-text";

const embedder = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY ?? "ollama",
  // 127.0.0.1, not localhost: Ollama binds IPv4 only, and Node 18's fetch has no
  // IPv6->IPv4 fallback, so "localhost" resolving to ::1 first gives ECONNREFUSED
  baseURL: process.env.EMBED_BASE_URL ?? "http://127.0.0.1:11434/v1",
});

/** The one place a vector gets produced, so indexing and search always agree on the model */
export async function embed(texts: string[]): Promise<number[][]> {
  // "float" is required: Ollama's base64 payload decodes to the wrong length in the OpenAI SDK
  const res = await embedder.embeddings.create({
    model: EMBED_MODEL,
    input: texts,
    encoding_format: "float",
  });
  return res.data.map((d) => d.embedding as number[]);
}
