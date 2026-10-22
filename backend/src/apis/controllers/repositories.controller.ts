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

// Repositories the user has connected to Codesight.
export async function listRepositories(_req: Request, res: Response<unknown, AuthLocals>) {
  res.json(await listUserRepositories(res.locals.user.id));
}

// GitLab projects the user is a member of and can pick from, with `connected` flags.
export async function listAvailableRepositories(_req: Request, res: Response<unknown, AuthLocals>) {
  res.json(await listAvailableGitLabRepositories(res.locals.user.id, res.locals.gitlabToken));
}

// Sets the user's connected repositories to the selected ones and adds a webhook to each.
// Responds { repositories, failures }: repos whose webhook couldn't be created are in `failures`, not connected.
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

  if (!result.ok && result.error === "webhook_url_not_configured") {
    res.status(503).json({ error: "WEBHOOK_BASE_URL is not configured on the backend" });
    return;
  }
  if (!result.ok && result.error === "bot_user_not_found") {
    res.status(503).json({ error: "GITLAB_BOT_USERNAME doesn't match a GitLab user" });
    return;
  }
  if (!result.ok && result.error === "already_connected") {
    res.status(409).json({
      error: "You already have one project connected. Disconnect it before connecting another.",
    });
    return;
  }
  if (!result.ok && result.error === "too_many_repositories") {
    res.status(409).json({ error: "You can connect only one project." });
    return;
  }
  if (!result.ok) {
    res.status(403).json({ error: "some repositories are not accessible", unknownIds: result.unknownIds });
    return;
  }

  res.json({ repositories: result.repositories, failures: result.failures });
}
