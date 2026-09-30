import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react"

import { AppHeader } from "@/components/app-header"
import { MergeRequestList } from "@/components/merge-request-list"
import { ApiError } from "@/lib/api"
import { fetchMergeRequests, fetchRepositories, type MergeRequest, type Repository } from "@/lib/repositories"
import { getAccessToken } from "@/lib/session"

export const metadata: Metadata = {
  title: "Merge requests · MR Agent",
}

export default async function RepositoryMergeRequestsPage(props: PageProps<"/repositories/[repositoryId]">) {
  const { repositoryId } = await props.params
  const callbackUrl = `/repositories/${repositoryId}`

  const token = await getAccessToken()
  if (!token) redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`)

  let repository: Repository | undefined
  let mergeRequests: MergeRequest[] = []
  let loadError = false
  try {
    // There's no single-repo endpoint; the connected list is small and gives us the name and link.
    const [repositories, mrs] = await Promise.all([
      fetchRepositories(token),
      fetchMergeRequests(token, repositoryId),
    ])
    repository = repositories.find((repo) => repo.id === repositoryId)
    mergeRequests = mrs
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`)
    }
    // 400 (malformed id) or 404 (not one of the user's connected repos).
    if (error instanceof ApiError && (error.status === 400 || error.status === 404)) notFound()
    loadError = true
  }
  if (!loadError && !repository) notFound()

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader />

      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-10 sm:px-8">
        <div className="flex flex-col gap-3">
          <Link
            href="/repositories"
            className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-4" />
            Repositories
          </Link>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-2xl font-semibold tracking-tight">{repository?.name ?? "Merge requests"}</h1>
              {repository && (
                <p className="mt-1 truncate font-mono text-sm text-muted-foreground">{repository.pathWithNamespace}</p>
              )}
            </div>
            {repository && (
              <a
                href={`${repository.webUrl}/-/merge_requests`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${repository.pathWithNamespace} merge requests on GitLab`}
                className="mt-2 text-muted-foreground hover:text-foreground"
              >
                <ExternalLinkIcon className="size-4" />
              </a>
            )}
          </div>
        </div>

        {loadError ? (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Couldn&apos;t load merge requests. Check that the backend is running and refresh the page.
          </p>
        ) : (
          <MergeRequestList mergeRequests={mergeRequests} />
        )}
      </main>
    </div>
  )
}
