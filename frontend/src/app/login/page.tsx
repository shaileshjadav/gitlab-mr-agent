import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"

import { GitLabSignIn } from "@/components/gitlab-sign-in"
import { Badge } from "@/components/ui/badge"
import { getAccessToken } from "@/lib/session"

export const metadata: Metadata = {
  title: "Sign in · Codesight",
}

// Column heights/offsets (in rem) for the decorative "diff" pattern behind the hero.
const BARS = [
  [6, 26], [10, 22], [14, 20], [9, 18], [18, 14], [12, 16], [22, 10],
  [16, 12], [26, 6], [20, 8], [30, 3], [24, 2], [18, 1], [12, 0], [8, 1],
]

function DiffPattern() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-start justify-center gap-1 pt-[12vh] opacity-40 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]"
    >
      {BARS.map(([height, offset], i) => (
        <div
          key={i}
          className="flex w-3 flex-col gap-1"
          style={{ marginTop: `${offset}rem` }}
        >
          {Array.from({ length: Math.ceil(height / 2) }, (_, j) => (
            <div
              key={j}
              className="rounded-[2px] bg-foreground/15"
              style={{ height: `${1 + ((i * 7 + j * 3) % 4) * 0.5}rem` }}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

// Only allow same-origin relative paths so ?callbackUrl can't redirect off-site.
function safeCallbackUrl(value: string | string[] | undefined) {
  const url = Array.isArray(value) ? value[0] : value
  return url?.startsWith("/") && !url.startsWith("//") ? url : "/"
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { callbackUrl, error } = await searchParams
  const redirectTo = safeCallbackUrl(callbackUrl)

  // Same check as proxy.ts, so an expired session stays here instead of bouncing back and forth.
  if (await getAccessToken()) {
    redirect(redirectTo)
  }

  return (
    <div className="grid min-h-svh flex-1 bg-background text-foreground lg:grid-cols-[2fr_1fr]">
      <section className="relative hidden items-center justify-center overflow-hidden bg-muted/40 px-8 lg:flex">
        <DiffPattern />
        <div className="relative max-w-xl text-center">
          <h1 className="text-5xl font-semibold tracking-tight text-balance">
            Every merge request, reviewed before you open it.
          </h1>
          <p className="mt-6 font-mono text-muted-foreground">
            AI code review for GitLab, grounded in your repository.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Badge variant="outline">Inline MR comments</Badge>
            <Badge variant="outline">Repo-aware context</Badge>
          </div>
        </div>
      </section>

      <section className="flex flex-col border-l border-border px-4 py-10 sm:px-8">
        <div className="mx-auto flex w-full max-w-xs flex-1 flex-col justify-center">
          <div className="text-center">
            <h2 className="text-xl font-semibold">Sign in to Codesight</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Welcome back, let&apos;s start reviewing.
            </p>
          </div>
          {error && (
            <p
              role="alert"
              className="mt-6 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-center text-sm text-destructive"
            >
              Sign-in failed. Please try again.
            </p>
          )}
          <div className="mt-6">
            <GitLabSignIn callbackUrl={redirectTo} />
          </div>
          <p className="mt-6 text-center text-sm text-muted-foreground">
            New to Codesight?{" "}
            <Link
              href="/login"
              className="font-medium text-foreground underline underline-offset-4"
            >
              Sign up with GitLab
            </Link>
          </p>
        </div>
        <p className="mx-auto max-w-sm text-center text-xs text-muted-foreground">
          By continuing, you agree to the{" "}
          <Link href="#" className="text-foreground hover:underline">
            Terms of Use
          </Link>{" "}
          and{" "}
          <Link href="#" className="text-foreground hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </section>
    </div>
  )
}
