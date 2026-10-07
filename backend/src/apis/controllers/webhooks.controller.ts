import type { Request, Response } from "express";

import { secretMatchesHash } from "../../util/secrets.js";
import { findRepositoryByProviderId } from "../models/repository.model.js";
import { dispatchGitLabEvent, gitlabPayloadProjectId } from "../services/webhook.service.js";

// Receives GitLab project webhooks created by Codesight. Each repo's hook has its own secret, sent by GitLab
// in X-Gitlab-Token and checked against the stored hash, so only GitLab (for that repo) can trigger work.
export async function receiveGitLabWebhook(req: Request, res: Response) {
  const token = req.header("x-gitlab-token");
  const projectId = gitlabPayloadProjectId(req.body);
  if (!token || !projectId) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }

  const repo = await findRepositoryByProviderId("gitlab", projectId);
  if (!repo?.webhookSecretHash || !secretMatchesHash(token, repo.webhookSecretHash)) {
    res.status(401).json({ error: "unauthorized" });
    return;
  }

  const outcome = await dispatchGitLabEvent(req.body);
  console.log(`[webhook] ${repo.pathWithNamespace} ${req.header("x-gitlab-event")}: ${outcome}`);

  res.status(202).json({ status: outcome });
}
