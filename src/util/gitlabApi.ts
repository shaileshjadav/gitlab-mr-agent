import { Gitlab } from "@gitbeaker/rest";

if (!process.env.gitlab_token) {
  throw new Error("GitLab token is not defined in the environment variables.");
}

export const api = new Gitlab({
  token: process.env.gitlab_token,
});
