"use server"

import { redirect } from "next/navigation"

import { connectRepositories } from "@/lib/repositories"
import { getAccessToken } from "@/lib/session"

// Saves the repositories picked on /repositories/connect.
export async function saveConnectedRepositoriesAction(providerRepoIds: string[]) {
  const token = await getAccessToken()
  if (!token) redirect("/login?callbackUrl=/repositories/connect")

  try {
    await connectRepositories(token, providerRepoIds)
    return { ok: true }
  } catch {
    // Already logged by the api interceptor.
    return { ok: false }
  }
}
