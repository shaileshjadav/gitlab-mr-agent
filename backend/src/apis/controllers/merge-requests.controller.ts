import type { Request, Response } from "express";
import { z } from "zod";

import type { AuthLocals } from "../middlewares/authenticate.js";
import { listRepositoryMergeRequests } from "../models/merge-request.model.js";
import { findUserRepository } from "../models/repository.model.js";

const paramsSchema = z.object({ repositoryId: z.uuid() });

// Merge requests Codesight has reviewed on one of the user's connected repositories, newest first.
// A repo the user isn't connected to is a 404, so its existence isn't revealed.
export async function listMergeRequests(req: Request, res: Response<unknown, AuthLocals>) {
  const parsed = paramsSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid repository id" });
    return;
  }

  const repository = await findUserRepository(res.locals.user.id, parsed.data.repositoryId);
  if (!repository) {
    res.status(404).json({ error: "repository not found" });
    return;
  }

  res.json(await listRepositoryMergeRequests(repository.id));
}
