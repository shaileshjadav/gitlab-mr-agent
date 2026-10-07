"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import { ExternalLinkIcon, PlusIcon, SearchIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { Repository } from "@/lib/repositories"

export function RepositoriesTable({ repositories }: { repositories: Repository[] }) {
  const [query, setQuery] = useState("")

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? repositories.filter((repo) => repo.pathWithNamespace.toLowerCase().includes(q)) : repositories
  }, [query, repositories])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative flex-1 sm:max-w-xs">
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
        <Button variant="outline" className="sm:ml-auto" nativeButton={false} render={<Link href="/repositories/connect" />}>
          <PlusIcon />
          Manage repositories
        </Button>
      </div>

      <div className="overflow-hidden rounded-lg border border-border">
        <div className="border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">
          Repository
        </div>
        {filtered.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            No repositories match your search.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {filtered.map((repo) => (
              <li
                key={repo.id}
                className="relative flex items-center gap-3 px-4 py-3 focus-within:bg-muted/40 hover:bg-muted/40"
              >
                <div className="min-w-0 flex-1">
                  {/* The link's overlay makes the whole row clickable without nesting the GitLab link inside it. */}
                  <Link
                    href={`/repositories/${repo.id}`}
                    className="block truncate text-sm font-medium outline-none after:absolute after:inset-0"
                  >
                    {repo.name}
                  </Link>
                  <p className="truncate font-mono text-xs text-muted-foreground">{repo.pathWithNamespace}</p>
                </div>
                {repo.visibility && (
                  <Badge variant="outline" className="hidden capitalize sm:inline-flex">
                    {repo.visibility}
                  </Badge>
                )}
                {repo.defaultBranch && (
                  <span className="hidden font-mono text-xs text-muted-foreground md:inline">{repo.defaultBranch}</span>
                )}
                <a
                  href={repo.webUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${repo.pathWithNamespace} on GitLab`}
                  className="relative z-10 text-muted-foreground hover:text-foreground"
                >
                  <ExternalLinkIcon className="size-4" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        {filtered.length} of {repositories.length} repositories
      </p>
    </div>
  )
}
