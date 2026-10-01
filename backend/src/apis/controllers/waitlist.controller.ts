import type { Request, Response } from "express";
import { z } from "zod";

import { joinWaitlist } from "../models/waitlist.model.js";

const joinSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  plan: z.enum(["free", "pro", "custom"]),
});

// Public: anyone on the pricing page can join a plan's waitlist. Responds 204 whether or not they'd joined before.
export async function joinPlanWaitlist(req: Request, res: Response) {
  const parsed = joinSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid body", issues: parsed.error.issues });
    return;
  }

  await joinWaitlist(parsed.data.email, parsed.data.plan);
  res.status(204).end();
}
