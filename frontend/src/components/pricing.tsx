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
  featured?: boolean
  // Available today, so the button points at the "Continue with GitLab" sign-in instead of opening the waitlist.
  signsIn?: boolean
}

const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    price: "$0",
    period: "/month",
    description: "Try CodeRoboAI on a single repository.",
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
    cta: "Purchase",
    featured: true,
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

// Pricing cards for the home page. Free points at the GitLab sign-in; billing isn't built yet, so the paid plans'
// buttons open a waitlist modal.
export function Pricing() {
  const [open, setOpen] = useState(false)
  const [plan, setPlan] = useState(PLANS[0])
  // Bumped on every open so the form starts empty; the plan is kept while closing so the exit animation has content.
  const [session, setSession] = useState(0)

  function openWaitlist(selected: Plan) {
    setPlan(selected)
    setSession((n) => n + 1)
    setOpen(true)
  }

  return (
    <>
      <ul className="mt-10 grid gap-4 lg:grid-cols-3">
        {PLANS.map((p) => (
          <li
            key={p.id}
            className={cn(
              "relative flex flex-col rounded-xl border bg-card p-6",
              p.featured ? "border-primary ring-1 ring-primary" : "border-border",
            )}
          >
            {p.featured && (
              <span className="absolute -top-2.5 left-6 rounded-full bg-primary px-2.5 py-0.5 font-mono text-[0.65rem] tracking-widest text-primary-foreground uppercase">
                Popular
              </span>
            )}
            <h3 className="font-medium">{p.name}</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">{p.description}</p>
            <p className="mt-5 flex items-baseline gap-1">
              <span className="text-3xl font-semibold tracking-tight">{p.price}</span>
              {p.period && <span className="text-sm text-muted-foreground">{p.period}</span>}
            </p>
            <ul className="mt-5 flex-1 space-y-2 text-sm">
              {p.features.map((feature) => (
                <li key={feature} className="flex gap-2">
                  <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  {feature}
                </li>
              ))}
            </ul>
            <Button
              size="lg"
              variant={p.featured ? "default" : "outline"}
              className="mt-6 h-10 w-full"
              onClick={() => (p.signsIn ? goToSignIn() : openWaitlist(p))}
            >
              {p.cta}
            </Button>
          </li>
        ))}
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

  if (joined) {
    return (
      <DialogContent>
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
    <DialogContent>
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
