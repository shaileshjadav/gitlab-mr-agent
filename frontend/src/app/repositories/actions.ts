"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { ApiError } from "@/lib/api"
import { connectRepositories, type ConnectFailure } from "@/lib/repositories"
import { getAccessToken } from "@/lib/session"

export type SaveResult =
  | { ok: true; failures: ConnectFailure[] }
  | { ok: false; message: string }

// Saves the repositories picked on /repositories/connect; the backend adds a webhook to each.
export async function saveConnectedRepositoriesAction(providerRepoIds: string[]): Promise<SaveResult> {
  const token = await getAccessToken()
  if (!token) redirect("/login?callbackUrl=/repositories/connect")

  try {
    const { failures } = await connectRepositories(token, providerRepoIds)
    // The sidebar lives in the /repositories layout, which client navigation doesn't re-render on its own.
    revalidatePath("/repositories", "layout")
    return { ok: true, failures }
  } catch (error) {
    // Already logged by the api interceptor.
    const message =
      error instanceof ApiError && error.status === 503
        ? "Webhooks aren't configured on the server yet (WEBHOOK_BASE_URL)."
        : "Couldn't save your selection. Please try again."
    return { ok: false, message }
  }
}
