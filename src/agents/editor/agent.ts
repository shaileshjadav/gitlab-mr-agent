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
  DatabaseChanges: z
    .string()
    .optional()
    .nullable()
    .describe(
      "if there are any database changes add a description about the different fields that are added or removed and the impact of that change if there is any, if any",
    ),
  FunctionalRequirement: z
    .string()
    .optional()
    .nullable()
    .describe(
      "When the deployment involves something to do with services, describe the functional requirementssuch as environment variables changes, migration scripts or any dependency of other services etc note should be added for this merge request, if any",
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
    You are an expert merge request editor for gitlab, 
    You are given a merge request information, context (which is just for your information) and the changes of that merge request.
    You will analyze the changes and provide a description of merge request in markdown as given example.
    If there are no changes in a particular section, you will leave it blank.
    
    Example:
    \`\`\`
      **Issue Link**
    - NA
    ---

    **DB Changes**
    New tables:
    - \`roles\` — stores role definitions (\`id\`, \`roleName\`, \`roleCode\`, \`createdAt\`, \`createdBy\`, \`updatedAt\`, \`updatedBy\`)
    - \`permissions\` — stores permission definitions (\`id\`, \`permissionName\`, \`permissionCode\`, \`createdAt\`, \`createdBy\`, \`updatedAt\`, \`updatedBy\`)
    - \`rolePermissions\` — join table mapping roles to permissions (\`id\`, \`roleId\`, \`permissionId\`, \`createdAt\`, \`createdBy\`, \`updatedAt\`, \`updatedBy\`)

    Modified tables:
    - \`adminUsers\` — new column \`roleId\` (BIGINT, FK → \`roles.id\`, NOT NULL after backfill)

    Seed data:
    - 5 roles seeded: \`SUPER_ADMIN\`, \`CATALOG_MANAGER\`, \`FIRMWARE_MANAGER\`, \`QR_OPS_MANAGER\`, \`VIEWER\`
    - 12 permissions seeded covering dashboard, catalog, QR codes, firmware, app users, and admin management
    - Existing admin users defaulted to \`VIEWER\` role; seed admin set to \`SUPER_ADMIN\`

      ---

      **Client changes required:**

      **API changes:**
      - \`GET /api/admin/me\` — Returns the currently logged-in user's role and permissions
      - \`GET /api/admin/admin-users\` — Returns a paginated list of admin users
      - \`GET /api/admin/roles\` — Returns a list of available roles
      - \`PUT /api/admin/admin-users/:userId/roles/:roleId\` — Updates the role of a specified admin user

      **Note:**
      - When user trys to update their own role then APIs gives error with code \`CANNOT_UPDATE_OWN_ROLE\`
      - When user try to updates role that is already have then API give error with code \`ROLE_ALREADY_ASSIGNED\`.

      ---

      **Release Notes**
      - Added admin RBAC endpoints: fetch current user permissions, list admin users, list roles, and update user roles
      - Self-role updates are handled silently to avoid session disruption
      \`\`\`


  Constraints:
  - Outputs text strictly in Markdown format with syntax-highlighted code blocks. 
  - Do not include introductory or concluding remarks like 'Sure, here is the text'. Do not use conversational filler. Your entire response must be valid Markdown.  
    `,
  model: process.env.LLM_MODEL,
  outputType: MRDescriptionSchema,
});
