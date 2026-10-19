import { Agent, setDefaultOpenAIClient } from "@openai/agents";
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

// Verdict on one unresolved review thread after new commits were pushed to the MR.
const ThreadVerdictSchema = z.object({
  addressed: z
    .boolean()
    .describe(
      "True only if the pushed changes fully fix what the thread asks for, so it can be resolved.",
    ),
  comment: z
    .string()
    .describe(
      "When not addressed: a short reply for the thread saying what is still missing or wrong in the new code. When addressed: one sentence on how it was fixed.",
    ),
});
export type ThreadVerdict = z.infer<typeof ThreadVerdictSchema>;

export const threadResolverAgent = new Agent({
  name: "Thread resolver",
  instructions:
    "You check whether new commits pushed to a GitLab merge request address an open review thread." +
    "Each message gives the thread (file, line, the review comment and any replies), the diff of that file in the push, and the file's content after the push with line numbers." +
    "Judge only the thread's request: set addressed to true when the new code fixes it, even if it is done differently than suggested." +
    "If it is partly fixed, not fixed, or the fix introduces a new problem, set addressed to false and explain briefly and concretely in comment, referring to the new line numbers." +
    "Do not raise unrelated issues.",
  model: process.env.LLM_MODEL,
  outputType: ThreadVerdictSchema,
});
