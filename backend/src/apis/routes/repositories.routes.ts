import { Router } from "express";

import {
  connectRepositories,
  listAvailableRepositories,
  listRepositories,
} from "../controllers/repositories.controller.js";
import { listMergeRequests } from "../controllers/merge-requests.controller.js";
import { requireGitLabToken, requireUser } from "../middlewares/authenticate.js";

export const repositoriesRouter = Router();

repositoriesRouter.use(requireGitLabToken, requireUser);

repositoriesRouter.get("/", listRepositories);
repositoriesRouter.get("/available", listAvailableRepositories);
repositoriesRouter.put("/", connectRepositories);
repositoriesRouter.get("/:repositoryId/merge-requests", listMergeRequests);
