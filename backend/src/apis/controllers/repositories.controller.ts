import type { Request, Response } from "express";
import { z } from "zod";

import type { AuthLocals } from "../middlewares/authenticate.js";
import { listUserRepositories } from "../models/repository.model.js";
import {
  connectGitLabRepositories,
  listAvailableGitLabRepositories,
} from "../services/repository.service.js";

const connectSchema = z.object({
  providerRepoIds: z.array(z.string().min(1)).max(2000),
});

// Repositories the user has connected to MR Agent.
export async function listRepositories(_req: Request, res: Response<unknown, AuthLocals>) {
  res.json(await listUserRepositories(res.locals.user.id));
}

// GitLab projects the user is a member of and can pick from, with `connected` flags.
export async function listAvailableRepositories(_req: Request, res: Response<unknown, AuthLocals>) {
  res.json(await listAvailableGitLabRepositories(res.locals.user.id, res.locals.gitlabToken));
}

// Sets the user's connected repositories to exactly the selected ones.
export async function connectRepositories(req: Request, res: Response<unknown, AuthLocals>) {
  const parsed = connectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid body", issues: parsed.error.issues });
    return;
  }

  const result = await connectGitLabRepositories(
    res.locals.user.id,
    res.locals.gitlabToken,
    parsed.data.providerRepoIds,
  );
  if (!result.ok) {
    res.status(403).json({ error: "some repositories are not accessible", unknownIds: result.unknownIds });
    return;
  }

  res.json(result.repositories);
}
