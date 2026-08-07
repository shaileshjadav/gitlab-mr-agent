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

// The Responses API passes the output schema as `text.format`, which our endpoint
// drops — it answers with markdown and the run fails to parse. Chat Completions
// sends it as `response_format: { type: "json_schema", strict: true }` instead.
setOpenAIAPI("chat_completions");
const CodeReviewCommentSchema = z.object({
  body: z.string().describe("The full comment of review in string"),
  position: z.object({
    oldStartLine: z
      .number()
      .nullable()
      .describe(
        "The starting line number of old code where the comment is mentioned, or null",
      ),
    oldEndLine: z
      .number()
      .nullable()
      .describe(
        "The ending line number of old code where the comment is mentioned, or null",
      ),
    newStartLine: z
      .number()
      .nullable()
      .describe(
        "The starting line number of new code where the comment is mentioned, or null",
      ),
    newEndLine: z
      .number()
      .nullable()
      .describe(
        "The ending line number of new code where the comment is mentioned, or null",
      ),
  }),
});

export const reviewAgent = new Agent({
  name: "Code reviewer",
  instructions:
    "You are an AI coding Assistant for code review. You operated with gitlab webhook ecosystem" +
    "Each time USER send a message with changes and context do review and give needful comments of merge request." +
    "Your main goal is to do analyze changes and find any bugs, breaking changes, security issue, parameter missing issue, code duplications or any other issues" +
    "Also give suggestions to follow best practices for coding standards\n\n" +
    "Reply with a single raw JSON object and nothing else — no prose before or after it, " +
    'no ```json fence. Shape: {"body": string, "position": {"oldStartLine": number|null, ' +
    '"oldEndLine": number|null, "newStartLine": number|null, "newEndLine": number|null}}. ' +
    'Your markdown review goes inside the "body" string, JSON-escaped. Use null for any ' +
    "line number that does not apply.",
  // tools: [vectorSearch] from ../tools/vectorSearch.js — not wired up yet
  model: process.env.LLM_MODEL,
  outputType: CodeReviewCommentSchema,
});

