import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { GitPullRequestIcon, MessageSquareCodeIcon, ScanSearchIcon } from "lucide-react"

import { GitLabSignIn } from "@/components/gitlab-sign-in"
import { Logo } from "@/components/logo"
import { ReviewPreview } from "@/components/review-preview"
import { getAccessToken } from "@/lib/session"

export const metadata: Metadata = {
  title: "Sign in · Codesight",
}

const STEPS = [
  { icon: GitPullRequestIcon, label: "Connect a GitLab repo" },
  { icon: ScanSearchIcon, label: "Codesight reads the whole codebase" },
  { icon: MessageSquareCodeIcon, label: "Reviews land inline on every MR" },
]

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
    <div className="relative isolate flex min-h-svh flex-1 flex-col overflow-hidden bg-background text-foreground">
      {/* Soft brand glow behind the preview; decorative only. */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/3 left-1/2 -z-10 size-[42rem] -translate-x-1/2 rounded-full bg-brand/10 blur-3xl"
      />

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center px-4 pt-16 pb-10 text-center sm:pt-24">
        <Logo size="lg" />

        <h1 className="mt-8 text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          See what your reviewers would miss.
        </h1>
        <p className="mt-4 max-w-md text-muted-foreground text-balance">
          AI code review for GitLab that understands your whole repository, not just the diff.
        </p>

        <div className="mt-8 w-full max-w-xs">
          {error && (
            <p
              role="alert"
              className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              Sign-in failed. Please try again.
            </p>
          )}
          <GitLabSignIn callbackUrl={redirectTo} />
          <p className="mt-3 text-xs text-muted-foreground">New here? The same button creates your account.</p>
        </div>

        <ReviewPreview className="mt-12 w-full" />

        <ol className="mt-10 grid w-full gap-4 text-sm text-muted-foreground sm:grid-cols-3">
          {STEPS.map(({ icon: Icon, label }, i) => (
            <li key={label} className="flex items-center gap-3 text-left sm:flex-col sm:text-center">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-brand/30 bg-brand/10 text-brand">
                <Icon className="size-4" aria-hidden />
              </span>
              <span>
                <span className="sr-only">Step {i + 1}: </span>
                {label}
              </span>
            </li>
          ))}
        </ol>
      </main>
    </div>
  )
}
