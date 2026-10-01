import { api } from "@/lib/api"

// Matches the backend's waitlist_plan enum.
export type WaitlistPlan = "free" | "pro" | "custom"

// Public endpoint, no token: anyone on the pricing page can join.
export async function joinWaitlist(email: string, plan: WaitlistPlan) {
  await api.post("/api/waitlist", { email, plan })
}
