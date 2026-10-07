import type { Request, Response } from "express";

import type { GitLabLocals } from "../middlewares/authenticate.js";
import { upsertUser } from "../models/user.model.js";

// Called on every successful sign-in. The identity comes from GitLab (via requireGitLabToken), not the
// request body, so a caller can only ever create/refresh the user their token belongs to.
// Repositories are not touched here; the user picks them on the frontend's connect page.
export async function upsertGitLabUser(_req: Request, res: Response<unknown, GitLabLocals>) {
  const { gitlabUser } = res.locals;

  const user = await upsertUser({
    provider: "gitlab",
    providerAccountId: String(gitlabUser.id),
    username: gitlabUser.username,
    name: gitlabUser.name,
    email: gitlabUser.email,
    avatarUrl: gitlabUser.avatar_url,
  });

  res.json(user);
}
