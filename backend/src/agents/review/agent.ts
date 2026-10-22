import { Agent, setDefaultOpenAIClient, setOpenAIAPI } from "@openai/agents";
import OpenAI from "openai";
import * as dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

// Point the Agents SDK at our self-hosted endpoint instead of api.openai.com
setDefaultOpenAIClient(
  new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL,
  }),
);

// // The Responses API passes the output schema as `text.format`, which our endpoint
// // drops — it answers with markdown and the run fails to parse. Chat Completions
// // sends it as `response_format: { type: "json_schema", strict: true }` instead.
// setOpenAIAPI("chat_completions");

// Define schema for the output of the review agent. It should be a JSON object.
const CodeIssuesOutputSchema = z.object({
  issues: z.array(
    z.object({
      category: z.enum([
        "bug",
        "breaking change",
        "security vulnerability",
        "code quality issue",
        "performance concern",
        "best practice violation",
        "other",
      ]),
      severity: z.enum(["low", "medium", "high"]),
      fileName: z
        .string()
        .nullable()
        .describe(
          "The exact new_path of the changed file this issue belongs to, matching one of the file names given in the Changes input. Null if the issue isn't tied to a specific file.",
        ),
      lineNumber: z
        .number()
        .nullable()
        .describe(
          "The new-file line number (from the diff hunk headers) this issue applies to. Null if not tied to a specific line.",
        ),
      description: z.string(),
      suggestion: z.string().optional().describe("Generate code suggestions or text if possible, otherwise leave blank."),
      codeSnippet: z.string().optional().describe("The corrected code that can be applied, with its indentation (it may span several lines). It is offered as a one-click GitLab suggestion, so give only the fixed code, never the problem. Leave blank if the fix isn't a direct replacement of that line."),
    }),
  ),
});
export type CodeIssuesOutputSchema = z.infer<typeof CodeIssuesOutputSchema>;

export const reviewAgent = new Agent({
  name: "Code reviewer",
  instructions:
    "You are an AI analyser for code review that automatically reviews merge requests of gitlab." +
    "When developers submit code, you will analyze the changes and provide comments on any issues found, such as bugs, breaking changes, security vulnerabilities, Code quality issues, Performance concerns, Best practice violations or any other potential problems." +
    "Each time USER send a message with changes and context do review and give needful comments of merge request." +
    "For every issue, set fileName to the exact new_path of the file it belongs to (as given in the Changes input) and lineNumber to the corresponding new-file line number, so comments can be posted inline on the correct diff line.",
  // tools: [createVectorSearch(collectionName)] from ../tools/vectorSearch.js — not wired up yet
  model: process.env.LLM_MODEL,
  outputType: CodeIssuesOutputSchema,
});
