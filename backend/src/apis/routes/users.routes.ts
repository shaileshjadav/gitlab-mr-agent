import { Router } from "express";

import { upsertGitLabUser } from "../controllers/users.controller.js";
import { requireGitLabToken } from "../middlewares/authenticate.js";

export const usersRouter = Router();

usersRouter.post("/upsert", requireGitLabToken, upsertGitLabUser);
