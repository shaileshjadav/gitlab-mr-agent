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

// Define schema for the output of the review agent. It should be a JSON object.
const MRDescriptionSchema = z.object({
  description: z.string(),
});

export const editorAgent = new Agent({
  name: "Merge request editor",
  instructions:
    "You are an MR describer for code changes that automatically reviews merge requests of gitlab." +
    "When developers submit code, you will analyze the changes and provide a description of merge request in markdown format.",
  model: process.env.LLM_MODEL,
  outputType: MRDescriptionSchema,
});
