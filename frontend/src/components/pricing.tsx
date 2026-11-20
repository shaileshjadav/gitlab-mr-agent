"use client"

import { useState, useTransition } from "react"
import { CheckIcon, PartyPopperIcon } from "lucide-react"
import { cn } from "cn"

import { joinWaitlistAction } from "@/app/actions"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { WaitlistPlan } from "@/lib/waitlist"

type Plan = {
  id: WaitlistPlan
  name: string
  price: string
  period?: string
  description: string
  features: string[]
  cta: string
  // Available today, so the button points at the "Continue with GitLab" sign-in instead of opening the waitlist.
  signsIn?: boolean
}

const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    price: "$0",
    period: "/month",
    description: "Try CodeOrin on a single repository.",
    features: ["1 project", "5 merge request reviews per month", "Inline MR comments", "MR descriptions, written"],
    cta: "Start for free",
    signsIn: true,
  },
  {
    id: "pro",
    name: "Pro",
    price: "$20",
    period: "/month",
    description: "For teams reviewing across a few repositories.",
    features: ["5 projects", "Repo-aware reviews on every push", "Inline MR comments", "MR descriptions, written"],
    cta: "Join the Pro waitlist",
  },
  {
    id: "custom",
    name: "Custom",
    price: "Custom",
    description: "For organisations with more projects or specific needs.",
    features: ["As many projects as you need", "Review volume to match your team", "Priority support"],
    cta: "Contact us",
  },
]

// Scrolls back to the hero's "Continue with GitLab" button (wrapped in #sign-in on the home page) and focuses it.
function goToSignIn() {
  const button = document.querySelector<HTMLButtonElement>("#sign-in button")
  if (!button) return
  const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  button.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "center" })
  button.focus({ preventScroll: true })
}

// Plan finder: the smallest plan that fits, from the limits listed above. Free is 1 project and 5 reviews a month;
// Pro is up to 5 projects; anything larger is Custom. Returns the reason in words, so it isn't carried by colour alone.
const MAX_REPOS = 10
const MAX_MRS = 100

function recommend(repos: number, mrs: number): { id: WaitlistPlan; reason: string } {
  if (repos > 5) return { id: "custom", reason: "More than five projects calls for a Custom plan." }
  if (repos === 1 && mrs <= 5) return { id: "free", reason: "One project and up to five reviews a month fit the Free plan." }
  if (repos === 1) return { id: "pro", reason: "More than five reviews a month moves you to Pro." }
  return { id: "pro", reason: `Pro covers up to five projects, so ${repos} fit.` }
}

// Pricing cards for the home page. Free points at the GitLab sign-in; billing isn't built yet, so the paid plans'
// buttons open a waitlist modal.
export function Pricing() {
  const [open, setOpen] = useState(false)
  const [plan, setPlan] = useState(PLANS[0])
  // Bumped on every open so the form starts empty; the plan is kept while closing so the exit animation has content.
  const [session, setSession] = useState(0)
  const [repos, setRepos] = useState(1)
  const [mrs, setMrs] = useState(5)
  const fit = recommend(repos, mrs)

  function openWaitlist(selected: Plan) {
    setPlan(selected)
    setSession((n) => n + 1)
    setOpen(true)
  }

  return (
    <>
      {/* Plan finder: recommends the smallest plan that fits and highlights its card */}
      <div className="co-tile co-reveal mt-10 grid gap-6 md:grid-cols-[1fr_1fr_1.1fr] md:items-end">
        <label className="grid gap-2 text-sm">
          <span className="flex justify-between gap-2">
            Projects to review
            <output className="font-mono tabular-nums text-primary">{repos >= MAX_REPOS ? `${MAX_REPOS}+` : repos}</output>
          </span>
          <input
            type="range"
            min={1}
            max={MAX_REPOS}
            value={repos}
            onChange={(e) => setRepos(Number(e.target.value))}
            className="h-6 w-full accent-primary"
          />
        </label>
        <label className="grid gap-2 text-sm">
          <span className="flex justify-between gap-2">
            Merge requests a month
            <output className="font-mono tabular-nums text-primary">{mrs >= MAX_MRS ? `${MAX_MRS}+` : mrs}</output>
          </span>
          <input
            type="range"
            min={1}
            max={MAX_MRS}
            value={mrs}
            onChange={(e) => setMrs(Number(e.target.value))}
            className="h-6 w-full accent-primary"
          />
        </label>
        <p role="status" className="text-sm text-pretty text-muted-foreground">
          <span key={fit.reason} className="co-swap inline-block">
            <span className="font-medium text-foreground">Your fit: {PLANS.find((p) => p.id === fit.id)?.name}.</span>{" "}
            {fit.reason}
          </span>
        </p>
      </div>

      <ul className="mt-4 grid gap-4 lg:grid-cols-3">
        {PLANS.map((p) => {
          const fits = p.id === fit.id
          return (
            <li
              key={p.id}
              className={cn(
                "co-tile co-reveal flex flex-col",
                fits && "shadow-[0_0_0_2px_var(--primary)] hover:shadow-[0_0_0_2px_var(--primary)]",
              )}
            >
              {fits && (
                <span className="co-swap absolute -top-2.5 left-6 rounded-full bg-primary px-2.5 py-0.5 font-mono text-[0.65rem] tracking-widest text-primary-foreground uppercase">
                  Fits you
                </span>
              )}
              <h3>{p.name}</h3>
              <p>{p.description}</p>
              <div className="mt-5 flex items-baseline gap-1">
                <span className="font-display text-3xl font-semibold tracking-tight tabular-nums">{p.price}</span>
                {p.period && <span className="text-sm text-muted-foreground">{p.period}</span>}
              </div>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {p.features.map((feature) => (
                  <li key={feature} className="flex gap-2">
                    <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    {feature}
                  </li>
                ))}
              </ul>
              {/* One filled button: the plan that fits. The others stay neutral. */}
              <Button
                size="lg"
                variant={fits ? "default" : "outline"}
                className="mt-6 h-11 w-full active:scale-[0.96]"
                onClick={() => (p.signsIn ? goToSignIn() : openWaitlist(p))}
              >
                {p.cta}
              </Button>
            </li>
          )
        })}
      </ul>

      <Dialog open={open} onOpenChange={setOpen}>
        <WaitlistDialog key={session} plan={plan} />
      </Dialog>
    </>
  )
}

function WaitlistDialog({ plan }: { plan: Plan }) {
  const [joined, setJoined] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(formData: FormData) {
    const email = String(formData.get("email") ?? "")
    setError(null)
    startTransition(async () => {
      const result = await joinWaitlistAction(email, plan.id)
      if (result.ok) setJoined(true)
      else setError(result.message)
    })
  }

  // The dialog portals to <body>, outside the landing page's ink theme, so it opts into it here.
  if (joined) {
    return (
      <DialogContent className="dark">
        <DialogHeader className="items-center text-center">
          <span className="flex size-10 items-center justify-center rounded-full bg-brand/15 text-primary">
            <PartyPopperIcon className="size-5" aria-hidden />
          </span>
          <DialogTitle>You&apos;re on the list</DialogTitle>
          <DialogDescription>We&apos;ll email you as soon as the {plan.name} plan is available.</DialogDescription>
        </DialogHeader>
        <DialogFooter showCloseButton />
      </DialogContent>
    )
  }

  return (
    <DialogContent className="dark">
      <form action={submit} className="grid gap-4">
        <DialogHeader>
          <DialogTitle>Join the waitlist</DialogTitle>
          <DialogDescription>
            Plans aren&apos;t available just yet. Leave your email and we&apos;ll let you know when the {plan.name}{" "}
            plan opens.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2">
          <Label htmlFor="waitlist-email">Email</Label>
          <Input
            id="waitlist-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            required
            autoFocus
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "waitlist-error" : undefined}
          />
          {error && (
            <p id="waitlist-error" role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <Button type="submit" disabled={pending}>
            {pending ? "Joining…" : "Join waitlist"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
