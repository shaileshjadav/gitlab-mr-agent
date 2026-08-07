import { tool } from "@openai/agents";
import { z } from "zod";
import { search } from "../indexer/search.js";

const PAGE_TYPES = [
    "onboarding",
    "infra_page",
    "architecture_diagram",
    "repo_overview",
    "layer_page",
    "module_page",
    "file_page",
    "symbol_spotlight",
    "api_contract",
] as const;

// Plain JSON Schema instead of Zod, because Zod params force strict mode and smaller
// models routinely omit the tuning fields. strict:false lets them send `query` alone.
const parameters = {
    type: "object" as const,
    properties: {
        query: {
            type: "string",
            description: "Natural language description of the code or behaviour to find",
        },
        limit: {
            type: "integer",
            minimum: 1,
            maximum: 20,
            description: "How many matches to return, defaults to 5",
        },
        page_type: {
            type: "string",
            enum: [...PAGE_TYPES],
            description: "Narrow the search to one kind of wiki page, e.g. file_page or api_contract",
        },
    },
    required: ["query"],
    additionalProperties: true as const,
};

// The SDK hands non-strict tools unvalidated args, so validate them here
const argsSchema = z.object({
    query: z.string(),
    limit: z.number().int().min(1).max(20).nullish(),
    page_type: z.enum(PAGE_TYPES).nullish(),
});

export const vectorSearch = tool({
    name: "vector_search",
    description:
        "Semantic search over the upmsvc codebase wiki. Returns the most relevant documentation " +
        "chunks with their source file paths. Use this to locate code before reviewing it.",
    parameters,
    strict: false,
    async execute(rawArgs) {
        const parsed = argsSchema.safeParse(rawArgs);
        if (!parsed.success) {
            return `Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`;
        }
        const { query, limit, page_type } = parsed.data;

        const filter = page_type
            ? { must: [{ key: "page_type", match: { value: page_type } }] }
            : undefined;

        const hits = await search(query, limit ?? 5, filter);

        if (hits.length === 0) return "No matches found.";

        return hits
            .map((hit, i) => {
                const p = hit.payload ?? {};
                return [
                    `### Result ${i + 1}: ${p.title} (score ${hit.score.toFixed(3)})`,
                    `path: ${p.target_path ?? "n/a"} | type: ${p.page_type} | layer: ${p.layer ?? "n/a"}`,
                    "",
                    p.content,
                ].join("\n");
            })
            .join("\n\n---\n\n");
    },
});