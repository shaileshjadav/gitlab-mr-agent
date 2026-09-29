import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { AppHeader } from "@/components/app-header"
import { RepositoryPicker } from "@/components/repository-picker"
import { ApiError } from "@/lib/api"
import { fetchAvailableRepositories, type AvailableRepository } from "@/lib/repositories"
import { getAccessToken } from "@/lib/session"

export const metadata: Metadata = {
  title: "Connect repositories · MR Agent",
}

export default async function ConnectRepositoriesPage() {
  const token = await getAccessToken()
  if (!token) redirect("/login?callbackUrl=/repositories/connect")

  let available: AvailableRepository[] = []
  let loadError = false
  try {
    available = await fetchAvailableRepositories(token)
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      redirect("/login?callbackUrl=/repositories/connect")
    }
    loadError = true
  }

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-10 sm:px-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Connect repositories</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Choose which GitLab projects MR Agent can review. Every project you&apos;re a member of is listed;
            nothing is stored until you save.
          </p>
        </div>

        {loadError ? (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Couldn&apos;t load your GitLab projects. Check that the backend is running and refresh the page.
          </p>
        ) : (
          <RepositoryPicker available={available} />
        )}
      </main>
    </div>
  )
}
