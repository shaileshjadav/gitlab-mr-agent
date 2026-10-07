import { Router } from "express";

import { receiveGitLabWebhook } from "../controllers/webhooks.controller.js";

// Called by GitLab, not by users: authenticated per repo by the webhook secret, not a bearer token.
export const webhooksRouter = Router();

webhooksRouter.post("/gitlab", receiveGitLabWebhook);
