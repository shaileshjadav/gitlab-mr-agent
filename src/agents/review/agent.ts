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
      lineNumber: z.number().nullable(),
      description: z.string(),
      suggestion: z.string().optional(),
    }),
  ),
});
export type CodeIssuesOutputSchema = z.infer<typeof CodeIssuesOutputSchema>;

export const reviewAgent = new Agent({
  name: "Code reviewer",
  instructions:
    "You are an AI analyser for code review that automatically reviews merge requests of gitlab." +
    "When developers submit code, you will analyze the changes and provide comments on any issues found, such as bugs, breaking changes, security vulnerabilities, Code quality issues, Performance concerns, Best practice violations or any other potential problems." +
    "Each time USER send a message with changes and context do review and give needful comments of merge request.",
  // tools: [vectorSearch] from ../tools/vectorSearch.js — not wired up yet
  model: process.env.LLM_MODEL,
  outputType: CodeIssuesOutputSchema,
});
