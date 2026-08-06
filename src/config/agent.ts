import { Agent, setDefaultOpenAIClient } from "@openai/agents";
import OpenAI from "openai";
import * as dotenv from "dotenv";

dotenv.config();

// Point the Agents SDK at our self-hosted endpoint instead of api.openai.com
setDefaultOpenAIClient(
  new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: process.env.OPENAI_BASE_URL,
  }),
);

export const reviewAgent = new Agent({
  name: "Code reviewer",
  instructions:
    "You are a code reviewer AI agent for the any codebase for our organization we are using gitlab. " +
    "You are given needful changes or context do review changes and give needful comments of merge request.",
  // tools: [vectorSearch] from ../tools/vectorSearch.js — not wired up yet
  model: process.env.LLM_MODEL,
});
