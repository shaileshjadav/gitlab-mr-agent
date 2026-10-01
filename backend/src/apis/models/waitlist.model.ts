import type { WaitlistPlan } from "../../generated/prisma/client.js";
import { prisma } from "../../store/db.js";

// Adds the email to the plan's waitlist; joining the same plan twice keeps the original entry.
export function joinWaitlist(email: string, plan: WaitlistPlan) {
  return prisma.waitlistEntry.upsert({
    where: { email_plan: { email, plan } },
    create: { email, plan },
    update: {},
  });
}
