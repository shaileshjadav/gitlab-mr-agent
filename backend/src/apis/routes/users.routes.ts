import { Router } from "express";

import { upsertGitLabUser } from "../controllers/users.controller.js";

export const usersRouter = Router();

usersRouter.post("/upsert", upsertGitLabUser);
