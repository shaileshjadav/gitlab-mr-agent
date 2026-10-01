import { Router } from "express";

import { joinPlanWaitlist } from "../controllers/waitlist.controller.js";

export const waitlistRouter = Router();

waitlistRouter.post("/", joinPlanWaitlist);
