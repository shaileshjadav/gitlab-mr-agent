import type { Request, Response } from "express";

import { fetchGitLabUser } from "../../util/gitlabUser.js";
import { upsertUser } from "../models/user.model.js";

// Called on every successful sign-in with the user's GitLab OAuth token. The identity comes from GitLab
// itself, not the request body, so a caller can only ever create/refresh the user their token belongs to.
export async function upsertGitLabUser(req: Request, res: Response) {
  const token = req.header("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) {
    res.status(401).json({ error: "missing bearer token" });
    return;
  }

  const profile = await fetchGitLabUser(token);
  if (!profile) {
    res.status(401).json({ error: "invalid gitlab token" });
    return;
  }

  const user = await upsertUser({
    provider: "gitlab",
    providerAccountId: String(profile.id),
    username: profile.username,
    name: profile.name,
    email: profile.email,
    avatarUrl: profile.avatar_url,
  });

  res.json(user);
}
