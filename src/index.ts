import {
  Agent,
  tool,
  run,
  OpenAIResponsesModel,
  setDefaultOpenAIClient,
} from "@openai/agents";
import OpenAI from "openai";
import { z } from "zod";
import * as dotenv from "dotenv";
import { vectorSearch } from "./tools/vectorSearch.js";
// import { loadDiffChunks } from "./diff/parseDiff.js";
// import { reviewDiff } from "./review/reviewDiff.js";
import { formatPatch, structuredPatch } from "diff";
import fs from "fs/promises";
import parseDiff, { Chunk } from "parse-diff";
import { embed, search } from "./indexer/qdrant.js";
dotenv.config();

interface SearchMatch {
  id: string | number;
  score: number;
  payload?: Record<string, unknown> | null;
}

const results: Record<string, SearchMatch[]> = {};

console.log(
  "proces,env",
  process.env.OPENAI_API_KEY,
  process.env.OPENAI_BASE_URL,
  process.env.LLM_MODEL,
);
const customOpenAIClient = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: process.env.OPENAI_BASE_URL,
});

// Pass the custom client instance to the Agents SDK
setDefaultOpenAIClient(customOpenAIClient);

function buildContext(matches: SearchMatch[]): string {
  return matches
    .map((match, index) => {
      const payload = (match.payload ?? {}) as {
        target_path?: string;
        title?: string;
        content?: string;
      };

      // The indexer stores one path field: `src/x/y.js` for a file page,
      // `src/x/y.js::someFunction` for a symbol page
      const [file, symbol] = (payload.target_path ?? "").split("::");

      return `
## Match ${index + 1}
Score: ${match.score.toFixed(3)}
File: ${file || "Unknown"}
Symbol: ${symbol ?? "Unknown"}

\`\`\`md
${payload.content ?? ""}
\`\`\`
`;
    })
    .join("\n");
}

function buildDiffQuery(chunks: Chunk[]) {
  return chunks
    .flatMap((chunk) => chunk.changes)
    .filter((change) => change.type === "add" || change.type === "del")
    .map((change) => change.content.replace(/^[-+]/, "").trim())
    .filter(Boolean)
    .join("\n");
}

// Machine-generated files carry no review signal but dominate the byte count
const SKIP_PATTERNS = [
  /(^|\/)package-lock\.json$/,
  /(^|\/)yarn\.lock$/,
  /(^|\/)pnpm-lock\.yaml$/,
  /\.min\.(js|css)$/,
  /(^|\/)(dist|build)\//,
];

const DIFF_CHAR_BUDGET = 24_000; // ~6k tokens of diff per call
const CONCURRENCY = 4; // the endpoint handles a few at once; higher just queues

/** The real diff text for one hunk, markers intact — unlike buildDiffQuery, which strips them for embedding */
function renderHunk(chunk: Chunk) {
  return [chunk.content, ...chunk.changes.map((c) => c.content)].join("\n");
}

/** Whole hunks grouped under the budget, cutting mid-hunk only when one hunk is itself too big */
function diffParts(chunks: Chunk[]) {
  const parts: string[] = [];
  let current: string[] = [];
  let size = 0;

  const flush = () => {
    if (current.length === 0) return;
    parts.push(current.join("\n"));
    current = [];
    size = 0;
  };

  for (const chunk of chunks) {
    const text = renderHunk(chunk);

    if (text.length > DIFF_CHAR_BUDGET) {
      flush();
      for (let i = 0; i < text.length; i += DIFF_CHAR_BUDGET) {
        parts.push(text.slice(i, i + DIFF_CHAR_BUDGET));
      }
      continue;
    }

    if (size + text.length > DIFF_CHAR_BUDGET) flush();
    current.push(text);
    size += text.length;
  }
  flush();

  return parts;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!, i);
      }
    }),
  );

  return out;
}

const agent = new Agent({
  name: "Code reviewer",
  instructions:
    "You are a code reviewer AI agent for the any codebase for our organization we are using gitlab. " +
    "You are given needful changes or context do review changes and give needful comments of merge request.",
  //   tools: [vectorSearch],
  model: process.env.LLM_MODEL,
});

// const parsedDiff = await loadDiffChunks("output.diff");
const patch = await fs.readFile("output.diff", "utf8");
const files = parseDiff(patch);
// console.log(JSON.stringify(files[0])); // number of patched files

// One prompt per file — or per part, for the few files too big to send whole
const jobs: { fileName: string; label: string; prompt: string }[] = [];

for (const file of files) {
  const fileName =
    file.to && file.to !== "/dev/null" ? file.to : (file.from ?? "");
  if (!fileName || fileName === "/dev/null") continue;
  if (SKIP_PATTERNS.some((re) => re.test(fileName))) {
    console.log(`${fileName}: skipped (generated)`);
    continue;
  }

  const query = buildDiffQuery(file.chunks);
  if (!query) continue;

  // The path lives in `target_path`, and `match.text` (not `value`) also reaches
  // that file's `path::symbol` symbol_spotlight pages
  const filter = {
    must: [{ key: "target_path", match: { text: fileName } }],
  };

  // Only part of the repo has wiki pages, so fall back to an unfiltered search
  const scoped = await search(query, 10, filter);
  const matches = scoped.length > 0 ? scoped : await search(query, 5);
  results[fileName] = matches;

  const context = buildContext(matches);
  const status = file.new ? "added" : file.deleted ? "deleted" : "modified";
  const parts = diffParts(file.chunks);

  console.log(
    `${fileName}: ${file.chunks.length} hunks, ${matches.length} matches` +
      (scoped.length === 0 ? " (unscoped fallback)" : "") +
      (parts.length > 1 ? `, split into ${parts.length} parts` : ""),
  );

  parts.forEach((part, i) => {
    const label = parts.length > 1 ? ` (part ${i + 1}/${parts.length})` : "";

    jobs.push({
      fileName,
      label,
      prompt: [
        "Review this one file from a merge request.",
        "",
        `File: ${fileName}${label} — ${status}, +${file.additions}/-${file.deletions}`,
        "",
        "Documentation indexed for this file, for context only — do not review it:",
        context,
        "",
        "Diff — these are the lines to review:",
        "```diff",
        part,
        "```",
        "",
        "Report only concrete problems: bugs, missing error handling, security issues,",
        "breaking API changes, missing validation. Each one as:",
        "`line reference — problem — suggested fix`. Skip style nits.",
        "If the change looks correct, reply exactly: LGTM",
      ].join("\n"),
    });
  });
}

console.log(
  `\n${jobs.length} prompts over ${Object.keys(results).length} files\n`,
);

const reviews = await mapWithConcurrency(jobs, CONCURRENCY, async (job, i) => {
  try {
    console.log("prompt", job.prompt);
    const result = await run(agent, job.prompt);
    const body = (result.finalOutput ?? "").trim();
    console.log(
      `[${i + 1}/${jobs.length}] ${job.fileName}${job.label} — ${body === "LGTM" ? "LGTM" : "comments"}`,
    );
    return { ...job, body };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.log(
      `[${i + 1}/${jobs.length}] ${job.fileName}${job.label} — failed: ${message}`,
    );
    return { ...job, body: `_Review failed: ${message}_` };
  }
});

const findings = reviews.filter((r) => r.body && r.body !== "LGTM");

await fs.writeFile(
  "review.md",
  [
    "# Merge request review",
    "",
    `Reviewed ${jobs.length} prompts over ${Object.keys(results).length} files, ${findings.length} with comments.`,
    "",
    ...findings.map((r) => `## ${r.fileName}${r.label}\n\n${r.body}\n`),
  ].join("\n"),
  "utf8",
);

console.log(
  `\nwrote review.md — ${findings.length}/${jobs.length} have comments`,
);

