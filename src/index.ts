import fs from "fs/promises";
import parseDiff from "parse-diff";
import { run } from "@openai/agents";
import { reviewAgent } from "./config/agent.js";
import {
  buildDiffQuery,
  diffParts,
  fileNameOf,
  isGenerated,
  statusOf,
} from "./diff/hunks.js";
import { retrieveContext } from "./review/context.js";
import { reviewPrompt } from "./review/prompt.js";
import { buildReport, findingsOf } from "./review/report.js";
import { mapWithConcurrency } from "./util/concurrency.js";

const DIFF_FILE = "output.diff";
const OUT_FILE = "review.md";
const CONCURRENCY = 4; // the endpoint handles a few at once; higher just queues

const files = parseDiff(await fs.readFile(DIFF_FILE, "utf8"));

// One prompt per file — or per part, for the few files too big to send whole
const jobs: { fileName: string; label: string; prompt: string }[] = [];
const reviewedFiles = new Set<string>();

for (const file of files) {
  const fileName = fileNameOf(file);
  if (!fileName) continue;

  if (isGenerated(fileName)) {
    console.log(`${fileName}: skipped (generated)`);
    continue;
  }

  const query = buildDiffQuery(file.chunks);
  if (!query) continue;

  const context = await retrieveContext(fileName, query);
  const parts = diffParts(file.chunks);
  reviewedFiles.add(fileName);

  console.log(
    `${fileName}: ${file.chunks.length} hunks, ${context.matches.length} matches` +
      (context.scoped ? "" : " (unscoped fallback)") +
      (parts.length > 1 ? `, split into ${parts.length} parts` : ""),
  );

  parts.forEach((part, i) => {
    const label = parts.length > 1 ? ` (part ${i + 1}/${parts.length})` : "";

    jobs.push({
      fileName,
      label,
      prompt: reviewPrompt({
        fileName,
        label,
        status: statusOf(file),
        additions: file.additions,
        deletions: file.deletions,
        context: context.text,
        diff: part,
      }),
    });
  });
}

console.log(`\n${jobs.length} prompts over ${reviewedFiles.size} files\n`);

const reviews = await mapWithConcurrency(jobs, CONCURRENCY, async (job, i) => {
  const progress = `[${i + 1}/${jobs.length}] ${job.fileName}${job.label}`;

  try {
    const result = await run(reviewAgent, job.prompt);
    const body = (result.finalOutput ?? "").trim();
    console.log(`${progress} — ${body === "LGTM" ? "LGTM" : "comments"}`);
    return { ...job, body };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.log(`${progress} — failed: ${message}`);
    return { ...job, body: `_Review failed: ${message}_` };
  }
});

const findings = findingsOf(reviews);

await fs.writeFile(
  OUT_FILE,
  buildReport(findings, jobs.length, reviewedFiles.size),
  "utf8",
);

console.log(
  `\nwrote ${OUT_FILE} — ${findings.length}/${jobs.length} have comments`,
);
