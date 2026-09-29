import { z } from "zod";

const GITLAB_URL = process.env.GITLAB_URL ?? "https://gitlab.com";

const gitlabUserSchema = z.object({
  id: z.number(),
  username: z.string().nullish(),
  name: z.string().nullish(),
  email: z.string().nullish(),
  avatar_url: z.string().nullish(),
});

export type GitLabUser = z.infer<typeof gitlabUserSchema>;

// Resolves the user a GitLab OAuth token belongs to; returns null when GitLab rejects the token.
export async function fetchGitLabUser(token: string): Promise<GitLabUser | null> {
  const res = await fetch(`${GITLAB_URL}/api/v4/user`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;

  return gitlabUserSchema.parse(await res.json());
}
