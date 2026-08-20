import fs from "fs/promises";
import parseDiff from "parse-diff";
import { addTraceProcessor, run, withTrace } from "@openai/agents";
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
import { createOtelTraceProcessor } from "./tracing/otelProcessor.js";

addTraceProcessor(createOtelTraceProcessor());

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
  let fullPrompt = `
    FileName: ${fileName};
  `;

  if (isGenerated(fileName)) {
    console.log(`${fileName}: skipped (generated)`);
    continue;
  }

  const query = buildDiffQuery(file.chunks);
  if (!query) continue;

  const context = await retrieveContext(fileName, query);
  reviewedFiles.add(fileName);
  fullPrompt += reviewPrompt({
    context: context.text,
    diff: query,
  });
  const result = await withTrace(
    "code-review",
    () => run(reviewAgent, fullPrompt),
    { metadata: { file: fileName } },
  );
  const review = result.finalOutput;

  console.log(`\n=== ${fileName} ===`);
  console.log(JSON.stringify(review, null, 2)); // raw so the markdown keeps its line breaks

  console.log(`\n=== ${fileName} trace ===`);
}
