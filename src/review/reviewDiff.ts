import { writeFile } from "node:fs/promises";
import { run, type Agent } from "@openai/agents";
import { loadDiffChunks, summarize, type DiffChunk } from "../diff/parseDiff.js";

// The endpoint handles a few calls at once; higher just queues and risks timeouts
const CONCURRENCY = 4;

export type ReviewOptions = {
    /** Only review files whose path matches, e.g. /^src\// */
    include?: RegExp;
    /** Stop after N chunks — handy while iterating on prompts */
    limit?: number;
    outFile?: string;
};

function chunkPrompt(chunk: DiffChunk, overview: string) {
    const part = chunk.partCount > 1 ? ` (part ${chunk.part} of ${chunk.partCount})` : "";

    return [
        "Review this one file from a merge request.",
        "",
        "Change set overview, for context only — do not review these other files:",
        "```",
        overview,
        "```",
        "",
        `File: ${chunk.path}${part} — ${chunk.status}, +${chunk.additions}/-${chunk.deletions}`,
        "",
        "```diff",
        chunk.text,
        "```",
        "",
        "The diff shows changed lines only. Call vector_search with the file path or the names of",
        "the functions involved to see how this code is used elsewhere before judging it.",
        "",
        "Report only concrete problems: bugs, missing error handling, security issues, breaking",
        "API changes, missing validation. Each one as: `line reference — problem — suggested fix`.",
        "Skip style nits. If the change looks correct, reply exactly: LGTM",
    ].join("\n");
}

async function mapWithConcurrency<T, R>(
    items: T[],
    limit: number,
    fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
    const results: R[] = new Array(items.length);
    let next = 0;

    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const i = next++;
            results[i] = await fn(items[i]!, i);
        }
    });

    await Promise.all(workers);
    return results;
}

export async function reviewDiff(
    agent: Agent<any, any>,
    diffPath: string,
    options: ReviewOptions = {}
) {
    const { files, skipped, chunks } = await loadDiffChunks(diffPath);
    const overview = summarize(files);

    let selected = options.include
        ? chunks.filter((c) => options.include!.test(c.path))
        : chunks;
    if (options.limit) selected = selected.slice(0, options.limit);

    console.log(
        `${files.length} files, ${chunks.length} chunks; reviewing ${selected.length}` +
        (skipped.length ? ` (skipped generated: ${skipped.join(", ")})` : "")
    );

    // const reviews = await mapWithConcurrency(selected, CONCURRENCY, async (chunk, i) => {
    //     try {
    //         const result = await run(agent, chunkPrompt(chunk, overview));
    //         const body = (result.finalOutput ?? "").trim();
    //         console.log(`[${i + 1}/${selected.length}] ${chunk.path} — ${body === "LGTM" ? "LGTM" : "comments"}`);
    //         return { chunk, body };
    //     } catch (err) {
    //         const message = err instanceof Error ? err.message : String(err);
    //         console.log(`[${i + 1}/${selected.length}] ${chunk.path} — failed: ${message}`);
    //         return { chunk, body: `_Review failed: ${message}_` };
    //     }
    // });

    // const findings = reviews.filter((r) => r.body && r.body !== "LGTM");

    // const report = [
    //     "# Merge request review",
    //     "",
    //     overview,
    //     "",
    //     `Reviewed ${selected.length} chunks, ${findings.length} with comments.`,
    //     "",
    //     ...findings.map((r) => {
    //         const part = r.chunk.partCount > 1 ? ` (part ${r.chunk.part}/${r.chunk.partCount})` : "";
    //         return `## ${r.chunk.path}${part}\n\n${r.body}\n`;
    //     }),
    // ].join("\n");

    // const outFile = options.outFile ?? "review.md";
    // await writeFile(outFile, report, "utf8");
    // console.log(`\nwrote ${outFile} — ${findings.length}/${selected.length} chunks have comments`);

    // return { report, findings, reviewed: selected.length };
    return {}
}