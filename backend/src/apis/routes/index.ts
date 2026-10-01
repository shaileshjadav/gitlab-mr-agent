import { Router } from "express";

import { repositoriesRouter } from "./repositories.routes.js";
import { usersRouter } from "./users.routes.js";
import { waitlistRouter } from "./waitlist.routes.js";
import { webhooksRouter } from "./webhooks.routes.js";

// Mounted at /api; add new resource routers here.
export const apiRouter = Router();

apiRouter.use("/users", usersRouter);
apiRouter.use("/repositories", repositoriesRouter);
apiRouter.use("/webhooks", webhooksRouter);
apiRouter.use("/waitlist", waitlistRouter);
