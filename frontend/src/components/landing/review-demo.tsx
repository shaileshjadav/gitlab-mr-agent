"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import {
  FileCodeIcon,
  FileTextIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  ScanEyeIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { cn } from "cn"

// Product-as-hero: a replayable, made-up merge request showing the five things CodeOrin does on every push.
// The data lives in this client module (not props from the page) so it isn't repeated in the RSC payload.

const STEP_MS = 1700

const STEPS = [
  { label: "Opened", caption: "Merge request !42 is opened. A GitLab webhook starts the review, nothing to trigger." },
  { label: "Context", caption: "CodeOrin searches the indexed repo and finds the 3 places that call getDisplayName()." },
  { label: "Scan", caption: "It reads the diff with those callers in mind, not the changed lines alone." },
  { label: "Flag", caption: "A removed null check is ranked a high-severity bug, anchored to line 14." },
  { label: "Comment", caption: "The comment lands on the exact line, and the MR description is written for you." },
] as const

const LAST = STEPS.length - 1

type DiffLine = { kind: "context" | "add" | "del"; oldNo?: number; newNo?: number; text: string; flagged?: boolean }

// The null guard was removed, so `user.email` throws for unknown ids.
const LINES: DiffLine[] = [
  { kind: "context", oldNo: 12, newNo: 12, text: "export async function getDisplayName(id: string) {" },
  { kind: "context", oldNo: 13, newNo: 13, text: "  const user = await db.user.findUnique({ where: { id } })" },
  { kind: "del", oldNo: 14, text: "  if (!user) return null" },
  { kind: "del", oldNo: 15, text: "  return user.name" },
  { kind: "add", newNo: 14, text: "  const profile = await fetchProfile(user.email)", flagged: true },
  { kind: "add", newNo: 15, text: "  return profile.displayName ?? user.name" },
  { kind: "context", oldNo: 16, newNo: 16, text: "}" },
]

const CALLERS = ["app/header.tsx", "invite.service.ts", "audit-log.ts"]

const lineStyles: Record<DiffLine["kind"], string> = {
  context: "text-muted-foreground",
  add: "bg-emerald-500/10 text-foreground",
  del: "bg-red-500/10 text-muted-foreground line-through decoration-red-400/40",
}

const signs: Record<DiffLine["kind"], string> = { context: " ", add: "+", del: "-" }

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)"

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

export function ReviewDemo({ className }: { className?: string }) {
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  )
  const [chosenStep, setStep] = useState(0)
  const [touched, setTouched] = useState(false)
  const [playing, setPlaying] = useState(false)
  const ref = useRef<HTMLElement>(null)

  // With reduced motion and no interaction yet, show the finished review instead of playing it.
  const step = reducedMotion && !touched ? LAST : chosenStep

  // Start once, when the card is mostly on screen.
  useEffect(() => {
    if (reducedMotion) return
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setPlaying(true)
          observer.disconnect()
        }
      },
      { threshold: 0.4 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [reducedMotion])

  // Advance while playing; the step that reaches the end also stops playback.
  useEffect(() => {
    if (!playing || step >= LAST) return
    const timer = setTimeout(() => {
      setStep(step + 1)
      if (step + 1 >= LAST) setPlaying(false)
    }, STEP_MS)
    return () => clearTimeout(timer)
  }, [playing, step])

  function togglePlay() {
    setTouched(true)
    if (playing) return setPlaying(false)
    if (step >= LAST) setStep(0)
    setPlaying(true)
  }

  function goTo(i: number) {
    setTouched(true)
    setPlaying(false)
    setStep(i)
  }

  const ControlIcon = playing ? PauseIcon : step >= LAST ? RotateCcwIcon : PlayIcon
  const controlLabel = playing ? "Pause" : step >= LAST ? "Replay" : "Play"

  return (
    <figure
      ref={ref}
      aria-label="Example: CodeOrin reviews a merge request step by step"
      className={cn("overflow-hidden rounded-[1.25rem] bg-card text-left shadow-[0_0_0_1px_oklch(1_0_0/0.08)]", className)}
    >
      {/* Header: the example MR and the play control */}
      <div className="flex items-center gap-3 border-b border-border px-4 py-2.5">
        <span className="shrink-0 font-mono text-xs whitespace-nowrap text-muted-foreground">Example MR</span>
        <span className="truncate text-sm font-medium">!42 Show profile names in the header</span>
        <button
          type="button"
          onClick={togglePlay}
          className="relative ml-auto inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-muted px-3 text-xs font-medium transition-[scale,background-color] duration-150 ease-out after:absolute after:-inset-1.5 hover:bg-secondary active:scale-[0.96]"
        >
          <ControlIcon className="size-3.5" aria-hidden />
          {controlLabel}
        </button>
      </div>

      {/* Step rail: each step is a button; the current one fills its bar while playing */}
      <ol className="grid grid-cols-5 gap-1 px-4 pt-3">
        {STEPS.map((s, i) => (
          <li key={s.label}>
            <button
              type="button"
              onClick={() => goTo(i)}
              aria-current={i === step ? "step" : undefined}
              aria-label={`Step ${i + 1}: ${s.label}`}
              className={cn(
                "flex min-h-11 w-full flex-col justify-end gap-1.5 rounded-md text-left font-mono text-[0.7rem] transition-colors duration-150 sm:min-h-10",
                i <= step ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span aria-hidden>
                {i + 1}
                <span className="hidden sm:inline">. {s.label}</span>
              </span>
              <span className="block h-0.5 overflow-hidden rounded-full bg-muted">
                {i <= step && (
                  <span
                    key={`${i}-${playing}`}
                    className={cn(
                      "block h-full origin-left bg-primary",
                      i === step && playing && "motion-safe:animate-[co-fill_var(--co-step)_linear_both]",
                    )}
                    style={{ "--co-step": `${STEP_MS}ms` } as React.CSSProperties}
                  />
                )}
              </span>
            </button>
          </li>
        ))}
      </ol>

      <p className="min-h-[3.75rem] px-4 pt-3 text-sm text-pretty text-muted-foreground sm:min-h-[2.75rem]">
        <span key={step} className="co-swap block">
          {STEPS[step].caption}
        </span>
      </p>

      {/* Callers found in the indexed repo (step 2 on) */}
      <div
        className={cn(
          "flex flex-wrap items-center gap-1.5 px-4 pt-2 transition-opacity duration-300",
          step >= 1 ? "opacity-100" : "invisible opacity-0",
        )}
      >
        <span className="text-xs text-muted-foreground">Callers:</span>
        {CALLERS.map((file) => (
          <span key={file} className="co-chip">
            {file}
          </span>
        ))}
      </div>

      {/* The diff */}
      <div className="m-4 mb-0 overflow-hidden rounded-xl bg-background shadow-[0_0_0_1px_oklch(1_0_0/0.06)]">
        <div className="flex items-center gap-2 border-b border-border px-3 py-2 font-mono text-xs text-muted-foreground">
          <FileCodeIcon className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">src/services/user.service.ts</span>
          <span className="ml-auto shrink-0">
            <span className="text-emerald-400">+2</span> <span className="text-red-400">-2</span>
          </span>
        </div>
        <div aria-hidden className="relative overflow-x-auto overflow-y-hidden py-1 font-mono text-xs leading-6">
          <div className="relative min-w-max">
            {LINES.map((line, i) => {
              const flagged = line.flagged && step >= 3
              return (
                <div key={i} className={cn("flex", lineStyles[line.kind])}>
                  <span className="w-8 shrink-0 pr-2 text-right text-muted-foreground/50 select-none">{line.oldNo}</span>
                  <span className="w-8 shrink-0 pr-2 text-right text-muted-foreground/50 select-none">{line.newNo}</span>
                  <span
                    className={cn(
                      "flex-1 pr-4 whitespace-pre transition-[background-color,box-shadow] duration-300",
                      flagged && "bg-amber-500/15 shadow-[inset_2px_0_0_var(--color-amber-400)]",
                    )}
                  >
                    <span className="select-none">{signs[line.kind]} </span>
                    {line.text}
                  </span>
                </div>
              )
            })}
            {step === 2 && (
              <div className="pointer-events-none absolute inset-x-0 h-10 -translate-y-1/2 bg-linear-to-b from-transparent via-brand/30 to-transparent motion-safe:animate-[co-scan_1500ms_ease-in-out_both] motion-reduce:hidden" />
            )}
          </div>
        </div>
      </div>

      {/* The posted comment and description (last step); kept in layout so the card never jumps */}
      <div
        className={cn(
          "m-4 rounded-xl bg-background p-3 shadow-[0_0_0_1px_oklch(1_0_0/0.06)] transition-[opacity,translate] duration-300 ease-out",
          step >= LAST ? "opacity-100" : "invisible translate-y-2 opacity-0",
        )}
      >
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="flex size-5 items-center justify-center rounded bg-brand text-brand-foreground">
            <ScanEyeIcon className="size-3" aria-hidden />
          </span>
          <span className="font-medium">CodeOrin</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-medium text-amber-400">
            <TriangleAlertIcon className="size-3" aria-hidden />
            Bug · high
          </span>
          <span className="font-mono text-muted-foreground">line 14</span>
        </div>
        <p className="mt-2 text-sm text-pretty">
          <code className="font-mono text-xs text-primary">user</code> can be{" "}
          <code className="font-mono text-xs text-primary">null</code> here. The guard was removed, so this throws for
          unknown ids. Keep <code className="font-mono text-xs text-primary">if (!user) return null</code> before
          fetching the profile.
        </p>
        <p className="mt-2 flex items-center gap-1.5 border-t border-border pt-2 text-xs text-muted-foreground">
          <FileTextIcon className="size-3.5 shrink-0" aria-hidden />
          MR description written: what it does, database changes, release notes.
        </p>
      </div>
    </figure>
  )
}
