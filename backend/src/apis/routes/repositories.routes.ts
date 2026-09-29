import { Router } from "express";

import {
  connectRepositories,
  listAvailableRepositories,
  listRepositories,
} from "../controllers/repositories.controller.js";
import { requireGitLabToken, requireUser } from "../middlewares/authenticate.js";

export const repositoriesRouter = Router();

repositoriesRouter.use(requireGitLabToken, requireUser);

repositoriesRouter.get("/", listRepositories);
repositoriesRouter.get("/available", listAvailableRepositories);
repositoriesRouter.put("/", connectRepositories);
