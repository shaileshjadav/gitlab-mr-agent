import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { AppHeader } from "@/components/app-header"
import { RepositoriesTable } from "@/components/repositories-table"
import { ApiError } from "@/lib/api"
import { fetchRepositories, type Repository } from "@/lib/repositories"
import { getAccessToken } from "@/lib/session"

export const metadata: Metadata = {
  title: "Repositories · MR Agent",
}

export default async function RepositoriesPage() {
  const token = await getAccessToken()
  if (!token) redirect("/login?callbackUrl=/repositories")

  let repositories: Repository[] = []
  let loadError = false
  try {
    repositories = await fetchRepositories(token)
  } catch (error) {
    // 401/403: token revoked on GitLab or user row missing — signing in again fixes both.
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      redirect("/login?callbackUrl=/repositories")
    }
    loadError = true
  }

  // First visit (e.g. right after the first sign-in): let the user pick which repos to connect.
  if (!loadError && repositories.length === 0) redirect("/repositories/connect")

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader />

      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-10 sm:px-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Repositories</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            GitLab projects connected to MR Agent.
          </p>
        </div>

        {loadError ? (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Couldn&apos;t load repositories. Check that the backend is running and refresh the page.
          </p>
        ) : (
          <RepositoriesTable repositories={repositories} />
        )}
      </main>
    </div>
  )
}
