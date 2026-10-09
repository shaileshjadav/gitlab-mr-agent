import { Gitlab } from "@gitbeaker/rest";

if (!process.env.GITLAB_BOT_TOKEN) {
  throw new Error("GitLab token is not defined in the environment variables.");
}

export const api = new Gitlab({
  token: process.env.GITLAB_BOT_TOKEN,
});
