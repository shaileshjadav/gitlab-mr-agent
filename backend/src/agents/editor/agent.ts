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

// Define schema for the output of the review agent. Each list field is a set
// of short, plain-text bullet points — headings and "- " markers are added
// when the description is assembled, not by the model.
const MRDescriptionSchema = z.object({
  databaseChanges: z
    .array(z.string())
    .optional()
    .nullable()
    .describe(
      "Bullet points describing any database migration changes added or removed and the impact of that change, if any",
    ),
  description: z
    .string()
    .optional()
    .nullable()
    .describe("Short description of the bug fix or change, if any"),
  FunctionalRequirement: z
    .array(z.string())
    .optional()
    .nullable()
    .describe(
      "Bullet points of functional requirements when the deployment involves services, such as environment variable changes, migration scripts, or dependencies on other services, if any",
    ),
  clientChangesRequired: z
    .array(z.string())
    .optional()
    .nullable()
    .describe(
      "Bullet points listing APIs or client (mobile, web, desktop) changes required for this merge request, if any",
    ),
  ReleaseNotes: z
    .array(z.string())
    .optional()
    .nullable()
    .describe(
      "Bullet points of release notes covering important features, improvements, and bug fixes in this MR, if any",
    ),
  IssueLink: z
    .string()
    .optional()
    .nullable()
    .describe("Link to the issue, if any"),
});

export type MRDescription = z.infer<typeof MRDescriptionSchema>;

export const editorAgent = new Agent({
  name: "Merge request editor",
  instructions: `
    Act as a senior software engineer.
    You are given a merge request information, context (which is just for your information) and the changes of that merge request.
    Analyze the following git diff and fill in the structured fields describing this merge request.
    If there are no changes relevant to a particular field, leave it blank.

  Constraints:
  - Each list field (databaseChanges, FunctionalRequirement, clientChangesRequired, ReleaseNotes) is an array of short, plain-text bullet points — one point per array item. Do not add "- " prefixes, markdown headings, or numbering; the caller renders those.
  - Keep each bullet point concise and specific (mention concrete file names, endpoints, or fields where relevant), with syntax-highlighted inline code where useful.
  - Do not include introductory or concluding remarks like 'Sure, here is the text'. Do not use conversational filler.
    `,
  model: process.env.LLM_MODEL,
  outputType: MRDescriptionSchema,
});
