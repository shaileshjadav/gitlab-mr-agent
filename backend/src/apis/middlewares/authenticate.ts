import type { NextFunction, Request, Response } from "express";

import { fetchGitLabUser, type GitLabUser } from "../../util/gitlab.js";
import { findUserByProviderAccount } from "../models/user.model.js";

import type { User } from "../../generated/prisma/client.js";

export type GitLabLocals = { gitlabToken: string; gitlabUser: GitLabUser };
export type AuthLocals = GitLabLocals & { user: User };

// Verifies the `Authorization: Bearer <GitLab OAuth token>` header with GitLab itself.
// Sets res.locals.gitlabToken and res.locals.gitlabUser.
export async function requireGitLabToken(req: Request, res: Response, next: NextFunction) {
  const token = req.header("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) {
    res.status(401).json({ error: "missing bearer token" });
    return;
  }

  const gitlabUser = await fetchGitLabUser(token);
  if (!gitlabUser) {
    res.status(401).json({ error: "invalid gitlab token" });
    return;
  }

  res.locals.gitlabToken = token;
  res.locals.gitlabUser = gitlabUser;
  next();
}

// Runs after requireGitLabToken; additionally requires the user to have signed in before. Sets res.locals.user.
export async function requireUser(_req: Request, res: Response, next: NextFunction) {
  const { gitlabUser } = res.locals as GitLabLocals;
  const user = await findUserByProviderAccount("gitlab", String(gitlabUser.id));
  if (!user) {
    res.status(403).json({ error: "user not registered, sign in first" });
    return;
  }

  res.locals.user = user;
  next();
}
