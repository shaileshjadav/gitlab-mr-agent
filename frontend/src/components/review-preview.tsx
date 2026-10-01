import { FileCodeIcon, ScanEyeIcon, TriangleAlertIcon } from "lucide-react"
import { cn } from "cn"

type DiffLine = {
  kind: "context" | "add" | "del"
  oldNo?: number
  newNo?: number
  text: string
  // The line the example review comment is anchored to.
  flagged?: boolean
}

// A small, plausible MR diff: the null guard was removed, so `user.email` can throw.
const LINES: DiffLine[] = [
  { kind: "context", oldNo: 12, newNo: 12, text: "export async function getDisplayName(id: string) {" },
  { kind: "context", oldNo: 13, newNo: 13, text: "  const user = await db.user.findUnique({ where: { id } })" },
  { kind: "del", oldNo: 14, text: "  if (!user) return null" },
  { kind: "del", oldNo: 15, text: "  return user.name" },
  { kind: "add", newNo: 14, text: "  const profile = await fetchProfile(user.email)", flagged: true },
  { kind: "add", newNo: 15, text: "  return profile.displayName ?? user.name" },
  { kind: "context", oldNo: 16, newNo: 16, text: "}" },
]

// Timeline, in ms: lines stagger in, the scan sweeps them, then the finding is flagged and commented on.
const LINE_START = 200
const LINE_STEP = 110
const SCAN_START = LINE_START + LINES.length * LINE_STEP + 250
const SCAN_DURATION = 1500
const FLAG_AT = SCAN_START + SCAN_DURATION * 0.75
const COMMENT_AT = SCAN_START + SCAN_DURATION + 150

const delay = (ms: number) => ({ animationDelay: `${Math.round(ms)}ms` })

const lineStyles: Record<DiffLine["kind"], string> = {
  context: "text-muted-foreground",
  add: "bg-emerald-500/10 text-foreground",
  del: "bg-red-500/10 text-muted-foreground line-through decoration-red-400/40",
}

const signs: Record<DiffLine["kind"], string> = { context: " ", add: "+", del: "-" }

// Decorative illustration for the login page: what a CodeRoboAI review looks like on a merge request.
// `dark` switches this subtree to the ink palette, so it reads as a code window on the cream page.
export function ReviewPreview({ className }: { className?: string }) {
  return (
    <figure
      aria-label="Example: CodeRoboAI flags a possible null dereference in a merge request diff"
      className={cn(
        "dark overflow-hidden rounded-xl border border-border bg-card text-left text-foreground shadow-2xl shadow-[#11141c]/25",
        className,
      )}
    >
      <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-3 py-2 font-mono text-xs text-muted-foreground">
        <FileCodeIcon className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">src/services/user.service.ts</span>
        <span className="ml-auto shrink-0">
          <span className="text-emerald-400">+2</span> <span className="text-red-400">-2</span>
        </span>
      </div>

      {/* overflow-y-hidden: the scan band overhangs the lines and would otherwise add a vertical scrollbar. */}
      <div aria-hidden className="relative overflow-x-auto overflow-y-hidden font-mono text-xs leading-6">
        <div className="relative min-w-max">
          {LINES.map((line, i) => (
            <div
              key={i}
              style={delay(LINE_START + i * LINE_STEP)}
              className={cn(
                "flex motion-safe:animate-[cs-line-in_350ms_ease-out_both]",
                lineStyles[line.kind],
              )}
            >
              <span className="w-8 shrink-0 pr-2 text-right text-muted-foreground/50 select-none">{line.oldNo}</span>
              <span className="w-8 shrink-0 pr-2 text-right text-muted-foreground/50 select-none">{line.newNo}</span>
              <span
                style={line.flagged ? delay(FLAG_AT) : undefined}
                className={cn(
                  "flex-1 pr-4 whitespace-pre",
                  line.flagged &&
                    "bg-amber-500/15 shadow-[inset_2px_0_0_var(--color-amber-400)] motion-safe:animate-[cs-flag_400ms_ease-out_both]",
                )}
              >
                <span className="select-none">{signs[line.kind]} </span>
                {line.text}
              </span>
            </div>
          ))}

          {/* The "sight" passing over the diff. */}
          <div
            style={delay(SCAN_START)}
            className="pointer-events-none absolute inset-x-0 h-10 -translate-y-1/2 bg-linear-to-b from-transparent via-brand/25 to-transparent opacity-0 motion-safe:animate-[cs-scan_1500ms_ease-in-out_both] motion-reduce:hidden"
          />
        </div>
      </div>

      <div
        style={delay(COMMENT_AT)}
        className="m-3 rounded-lg border border-border bg-background p-3 motion-safe:animate-[cs-comment-in_450ms_ease-out_both]"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="flex size-5 items-center justify-center rounded bg-brand text-brand-foreground">
            <ScanEyeIcon className="size-3" aria-hidden />
          </span>
          <span className="font-medium">CodeRoboAI</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-medium text-amber-400">
            <TriangleAlertIcon className="size-3" aria-hidden />
            Bug · high
          </span>
          <span className="font-mono text-muted-foreground">line 14</span>
        </div>
        <p className="mt-2 text-sm">
          <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">user</code> can be{" "}
          <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">null</code> here. The guard on line 14
          was removed, so this throws for unknown ids.
        </p>
        <p className="mt-1.5 text-sm text-muted-foreground">
          <span className="font-medium text-primary">Suggestion:</span> keep{" "}
          <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">if (!user) return null</code> before
          fetching the profile.
        </p>
      </div>
    </figure>
  )
}
