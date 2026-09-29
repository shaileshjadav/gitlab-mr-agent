import { Router } from "express";

import { usersRouter } from "./users.routes.js";

// Mounted at /api; add new resource routers here.
export const apiRouter = Router();

apiRouter.use("/users", usersRouter);
