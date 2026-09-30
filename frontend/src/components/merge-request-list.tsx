import { ArrowRightIcon, ExternalLinkIcon, GitBranchIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type { MergeRequest, ReviewStatus } from "@/lib/repositories"

const reviewStatusLabels: Record<ReviewStatus, string> = {
  pending: "Review pending",
  in_progress: "Reviewing",
  completed: "Reviewed",
  failed: "Review failed",
}

const reviewStatusVariants: Record<ReviewStatus, "default" | "secondary" | "destructive" | "outline"> = {
  pending: "outline",
  in_progress: "secondary",
  completed: "default",
  failed: "destructive",
}

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" })

export function MergeRequestList({ mergeRequests }: { mergeRequests: MergeRequest[] }) {
  if (mergeRequests.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
        No merge requests reviewed yet. They appear here once one is opened or updated on GitLab.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="grid gap-3 sm:grid-cols-2">
        {mergeRequests.map((mr) => (
          <li key={mr.id}>
            <MergeRequestCard mergeRequest={mr} />
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{mergeRequests.length} merge requests</p>
    </div>
  )
}

function MergeRequestCard({ mergeRequest: mr }: { mergeRequest: MergeRequest }) {
  const reviewedAt = mr.reviewedAt ?? mr.updatedAt

  return (
    <article className="flex h-full flex-col gap-3 rounded-lg border border-border p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs text-muted-foreground">!{mr.iid}</p>
          <h2 className="mt-0.5 line-clamp-2 text-sm font-medium">{mr.title}</h2>
        </div>
        {mr.webUrl && (
          <a
            href={mr.webUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open !${mr.iid} on GitLab`}
            className="text-muted-foreground hover:text-foreground"
          >
            <ExternalLinkIcon className="size-4" />
          </a>
        )}
      </div>

      {(mr.sourceBranch || mr.targetBranch) && (
        <p className="flex min-w-0 items-center gap-1.5 font-mono text-xs text-muted-foreground">
          <GitBranchIcon className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate" title={mr.sourceBranch ?? undefined}>{mr.sourceBranch ?? "?"}</span>
          <ArrowRightIcon className="size-3 shrink-0" aria-label="into" />
          <span className="truncate" title={mr.targetBranch ?? undefined}>{mr.targetBranch ?? "?"}</span>
        </p>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2">
        <Badge variant={reviewStatusVariants[mr.reviewStatus]}>{reviewStatusLabels[mr.reviewStatus]}</Badge>
        {mr.state && (
          <Badge variant="outline" className="capitalize">
            {mr.state}
          </Badge>
        )}
        <time dateTime={reviewedAt} className="ml-auto text-xs text-muted-foreground">
          {dateFormat.format(new Date(reviewedAt))}
        </time>
      </div>
    </article>
  )
}
