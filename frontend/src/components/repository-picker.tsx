"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState, useTransition } from "react"
import { SearchIcon } from "lucide-react"

import { saveConnectedRepositoriesAction } from "@/app/repositories/actions"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { AvailableRepository, ConnectFailure } from "@/lib/repositories"

const FAILURE_REASONS: Record<ConnectFailure["error"], string> = {
  insufficient_role: "you need the Maintainer or Owner role to add a webhook",
  insufficient_scope: "sign out and sign in again to grant the api permission",
  not_found: "the project wasn't found on GitLab",
  failed: "GitLab rejected the webhook, please try again",
}

export function RepositoryPicker({ available }: { available: AvailableRepository[] }) {
  const router = useRouter()
  const [selected, setSelected] = useState(
    () => new Set(available.filter((repo) => repo.connected).map((repo) => repo.providerRepoId)),
  )
  const [query, setQuery] = useState("")
  const [saving, startSave] = useTransition()
  const [saveError, setSaveError] = useState<string | null>(null)
  const [failures, setFailures] = useState<ConnectFailure[]>([])

  const hasConnected = available.some((repo) => repo.connected)

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? available.filter((repo) => repo.pathWithNamespace.toLowerCase().includes(q)) : available
  }, [query, available])

  const allVisibleSelected = visible.length > 0 && visible.every((repo) => selected.has(repo.providerRepoId))

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAllVisible() {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const repo of visible) {
        if (allVisibleSelected) next.delete(repo.providerRepoId)
        else next.add(repo.providerRepoId)
      }
      return next
    })
  }

  function save() {
    setSaveError(null)
    setFailures([])
    startSave(async () => {
      const result = await saveConnectedRepositoriesAction([...selected])
      if (!result.ok) {
        setSaveError(result.message)
        return
      }
      if (result.failures.length === 0) {
        router.push("/repositories")
        return
      }
      // The rest were saved; untick the repos that couldn't get a webhook and explain why.
      setFailures(result.failures)
      setSelected((prev) => {
        const next = new Set(prev)
        for (const failure of result.failures) next.delete(failure.providerRepoId)
        return next
      })
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <label className="relative sm:max-w-xs">
        <span className="sr-only">Search repositories</span>
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search repositories…"
          className="h-9 w-full rounded-md border border-input bg-transparent pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      </label>

      <div className="overflow-hidden rounded-lg border border-border">
        <label className="flex cursor-pointer items-center gap-3 border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">
          <input
            type="checkbox"
            checked={allVisibleSelected}
            onChange={toggleAllVisible}
            disabled={visible.length === 0}
            className="size-4 accent-primary"
          />
          {query ? "Select all matching" : "Select all"}
        </label>

        {visible.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            {available.length === 0
              ? "No GitLab projects found. You need to be a member of a project to connect it."
              : "No repositories match your search."}
          </p>
        ) : (
          <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">
            {visible.map((repo) => (
              <li key={repo.providerRepoId}>
                <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-muted/30">
                  <input
                    type="checkbox"
                    checked={selected.has(repo.providerRepoId)}
                    onChange={() => toggle(repo.providerRepoId)}
                    className="size-4 accent-primary"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{repo.name}</span>
                    <span className="block truncate font-mono text-xs text-muted-foreground">
                      {repo.pathWithNamespace}
                    </span>
                  </span>
                  {repo.visibility && (
                    <Badge variant="outline" className="hidden capitalize sm:inline-flex">
                      {repo.visibility}
                    </Badge>
                  )}
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>

      {saveError && (
        <p role="alert" className="text-sm text-destructive">
          {saveError}
        </p>
      )}

      {failures.length > 0 && (
        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
          <p className="font-medium text-destructive">
            {failures.length === 1 ? "1 repository wasn't" : `${failures.length} repositories weren't`} connected
            because its webhook couldn&apos;t be created:
          </p>
          <ul className="mt-1 list-disc pl-5 text-muted-foreground">
            {failures.map((failure) => (
              <li key={failure.providerRepoId}>
                <span className="font-mono text-foreground">{failure.pathWithNamespace}</span>:{" "}
                {FAILURE_REASONS[failure.error]}
              </li>
            ))}
          </ul>
          <Link href="/repositories" className="mt-2 inline-block font-medium underline underline-offset-4">
            Continue to repositories
          </Link>
        </div>
      )}

      <div className="flex items-center gap-3">
        <p className="mr-auto text-sm text-muted-foreground">
          {selected.size} of {available.length} selected
        </p>
        {hasConnected && (
          <Button variant="ghost" nativeButton={false} render={<Link href="/repositories" />}>
            Cancel
          </Button>
        )}
        <Button onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  )
}
