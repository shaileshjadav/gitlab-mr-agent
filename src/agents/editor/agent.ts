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
  databaseChanges: z
    .string()
    .optional()
    .nullable()
    .describe(
      "if there are any database changes add a description about the different fields that are added or removed and the impact of that change if there is any, if any",
    ),
  description: z
    .string()
    .optional()
    .nullable()
    .describe("if there description of bug fix, if any"),
  FunctionalRequirement: z
    .string()
    .optional()
    .nullable()
    .describe(
      "When the deployment involves something to do with services, describe the functional requirements such as environment variables changes, migration scripts or any dependency of other services etc note should be added for this merge request, if any",
    ),
  clientChangesRequired: z
    .string()
    .optional()
    .nullable()
    .describe(
      "List of APIs which needed to be implemented or any client (i. mobile, or a web or desktop) changes required for this merge request, if any",
    ),
  ReleaseNotes: z
    .string()
    .optional()
    .nullable()
    .describe(
      "Release notes including important features, improvements and bug fixes in this MR, if any",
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
    Analyze the following git diff and generate merge request description in markdown as given example.
    If there are no changes in a particular section, you will leave it blank.
    
    Example:
    ~~~md
      ## DB Changes
      - [if there are any database migration changes added or removed and the impact of that change if there is any]

      ## Functional Requirement
      - [When the deployment involves something to do with services, describe the functional requirements such as environment variables changes, migration scripts or any dependency of other services etc note should be added for this merge request]

      ## List of General Components affected
      - [List of APIs which are affected by this changes]

      ## Release notes
      - Release notes including important features, improvements and bug fixes in this merge request.
    ~~~


  Constraints:
  - Outputs text strictly in Markdown format with syntax-highlighted code blocks. 
  - Do not include introductory or concluding remarks like 'Sure, here is the text'. Do not use conversational filler. Your entire response must be valid Markdown.  
    `,
  model: process.env.LLM_MODEL,
  outputType: MRDescriptionSchema,
});
