"use server"

import { ApiError } from "@/lib/api"
import { joinWaitlist, type WaitlistPlan } from "@/lib/waitlist"

export type JoinWaitlistResult = { ok: true } | { ok: false; message: string }

// Called from the pricing section's waitlist modal; billing isn't built yet, so every plan button lands here.
export async function joinWaitlistAction(email: string, plan: WaitlistPlan): Promise<JoinWaitlistResult> {
  try {
    await joinWaitlist(email, plan)
    return { ok: true }
  } catch (error) {
    // Already logged by the api interceptor.
    const message =
      error instanceof ApiError && error.status === 400
        ? "Please enter a valid email address."
        : "Something went wrong. Please try again later."
    return { ok: false, message }
  }
}
