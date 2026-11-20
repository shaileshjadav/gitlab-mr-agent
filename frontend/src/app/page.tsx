import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import {
  CodeXmlIcon,
  FileTextIcon,
  GitPullRequestIcon,
  MessageSquareCodeIcon,
  ScanSearchIcon,
  ShieldAlertIcon,
  type LucideIcon,
} from "lucide-react"

import { GitLabSignIn } from "@/components/gitlab-sign-in"
import { Logo } from "@/components/logo"
import { Pricing } from "@/components/pricing"
import { ReviewPreview } from "@/components/review-preview"
import { pageMetadata, SITE_NAME, SITE_URL } from "@/lib/metadata"
import { getAccessToken } from "@/lib/session"

const DESCRIPTION =
  "CodeOrin is an AI code review agent for your code changes. It reviews every GitLab merge request with your whole codebase in context, ranks bugs and security issues by severity, and writes the MR description."

export const metadata: Metadata = pageMetadata({
  title: "CodeOrin · AI Code Review Agent for your code changes",
  description: DESCRIPTION,
  path: "/",
})

// Structured data for search engines: who makes CodeOrin, and what it is and costs. Prices match the Pricing component;
// only the plan you can sign up for today is listed as an offer.
const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/apple-icon`,
    },
    {
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      url: SITE_URL,
      description: DESCRIPTION,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Web",
      publisher: { "@id": `${SITE_URL}/#organization` },
      offers: { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD" },
    },
  ],
}

// `highlight` is appended to the title in the brand colour, like the emphasis in the hero heading
const STEPS: { icon: LucideIcon; title: string; highlight?: string; description: string }[] = [
  {
    icon: GitPullRequestIcon,
    title: "Connect a GitLab repo",
    description: "Sign in with GitLab and choose the projects you want CodeOrin to review.",
  },
  {
    icon: ScanSearchIcon,
    title: "CodeOrin reads the whole codebase",
    description: "Once your repo is connected, CodeOrin indexes it, so every review understands the full context.",
  },
  {
    icon: MessageSquareCodeIcon,
    title: "Reviews every code change",
    highlight: "automatically",
    description:
      "On every code change, CodeOrin comments on the exact lines that need attention and generates the change description.",
  },
]

const FEATURES: { icon: LucideIcon; title: string; description: string }[] = [
  {
    icon: ScanSearchIcon,
    title: "Repo-aware context",
    description:
      "Your codebase is indexed for semantic search, so every review sees the code a change touches, not just the diff.",
  },
  {
    icon: MessageSquareCodeIcon,
    title: "Inline MR comments",
    description: "Findings are anchored to the exact file and line, right where your team already reviews.",
  },
  {
    icon: ShieldAlertIcon,
    title: "Severity you can triage",
    description: "Bugs, security issues, breaking changes and performance concerns, each ranked low, medium or high.",
  },
  {
    icon: FileTextIcon,
    title: "MR descriptions, written",
    description: "A structured summary of each change: what it does, database changes, and release notes.",
  },
  {
    icon: GitPullRequestIcon,
    title: "Reviews on every push",
    description: "A webhook starts a review when an MR is opened, reopened or gets new commits. Nothing to trigger.",
  },
  {
    icon: CodeXmlIcon,
    title: "Polyglot by default",
    description: "TypeScript, JavaScript, Python, Go, Java, PHP, Ruby, C and C++, parsed into functions and classes.",
  },
]

// Plain text answers, kept in the server HTML (native <details>, no client JS) so crawlers read them.
// Every claim here must match the copy above, the Pricing component and the privacy page.
const FAQS: { question: string; answer: React.ReactNode }[] = [
  {
    question: "What is CodeOrin?",
    answer:
      "CodeOrin is an AI code review agent for GitLab merge requests. It reads your whole repository, reviews every code change, posts comments on the exact lines that need attention, ranks each finding by severity, and writes the merge request description for you.",
  },
  {
    question: "How is it different from an AI that only reads the diff?",
    answer:
      "When you connect a repository, CodeOrin indexes it for semantic search. During a review it pulls in the code a change touches, such as the functions it calls and the places that call it, so it can spot problems a diff alone hides: a removed null check, a changed function signature, or a caller that now breaks.",
  },
  {
    question: "Which Git platform does CodeOrin support?",
    answer:
      "CodeOrin works with GitLab. You sign in with your GitLab account, pick the projects you want reviewed, and reviews appear as comments on your merge requests, right where your team already works.",
  },
  {
    question: "When does a review run?",
    answer:
      "Automatically. A webhook starts a review whenever a merge request is opened, reopened or receives new commits, so there is nothing to trigger by hand and every push gets a fresh look.",
  },
  {
    question: "What kinds of issues does it flag?",
    answer:
      "Bugs, security issues, breaking changes and performance concerns. Each finding is ranked low, medium or high severity, so your team can fix what matters first and triage the rest.",
  },
  {
    question: "Which programming languages are supported?",
    answer:
      "TypeScript, JavaScript, Python, Go, Java, PHP, Ruby, C and C++. Code in these languages is parsed into functions and classes, so reviews reason about real code structure rather than raw lines of text.",
  },
  {
    question: "What does the generated MR description include?",
    answer:
      "A structured summary of the change: what it does, any database changes, and release notes. It gives reviewers the context they need before reading a single line of code.",
  },
  {
    question: "What happens to my code?",
    answer: (
      <>
        CodeOrin uses your code only to index connected repositories and review their merge requests, posting comments
        and descriptions back to GitLab. We do not sell your personal data or your code. Read the{" "}
        <Link href="/privacy" className="text-primary underline-offset-4 hover:underline">
          privacy policy
        </Link>{" "}
        for the details.
      </>
    ),
  },
  {
    question: "How much does CodeOrin cost?",
    answer:
      "You can start free with one project and five merge request reviews per month. The Pro plan covers five projects for $20 per month, and Custom plans suit organisations with more projects or specific needs.",
  },
]

// Where to go after sign-in. Only same-origin relative paths, so ?callbackUrl can't redirect off-site;
// never "/" itself, since a signed-in visit here redirects and would loop.
function safeCallbackUrl(value: string | string[] | undefined) {
  const url = Array.isArray(value) ? value[0] : value
  return url?.startsWith("/") && !url.startsWith("//") && url !== "/" ? url : "/repositories"
}

// Public home page: the landing page and sign-in in one. Signed-in visitors go straight to the app.
export default async function HomePage({ searchParams }: PageProps<"/">) {
  const { callbackUrl, error } = await searchParams
  const redirectTo = safeCallbackUrl(callbackUrl)

  // Same check as proxy.ts, so an expired session stays here instead of bouncing back and forth.
  if (await getAccessToken()) {
    redirect(redirectTo)
  }

  return (
    <div className="relative isolate flex min-h-svh flex-1 flex-col overflow-hidden bg-background text-foreground">
      <script
        type="application/ld+json"
        // Escaping "<" stops the JSON from closing the script tag early.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }}
      />

      {/* Soft brand glow behind the hero; decorative only. */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-0 left-1/2 -z-10 size-[42rem] -translate-x-1/2 rounded-full bg-brand/15 blur-3xl"
      />

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center px-4 pt-16 pb-20 sm:pt-24">
        <section className="flex w-full max-w-2xl flex-col items-center text-center">
          <Logo size="lg" />

          {/* Smaller and tighter below sm so the longer tag stays on one line on phones */}
          <p className="mt-8 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 font-mono text-[0.65rem] tracking-wider text-muted-foreground uppercase sm:text-[0.7rem] sm:tracking-widest">
            <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-brand" />
            AI Code Review Agent for your code changes
          </p>

          <h1 className="mt-5 text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
            See what your reviewers{" "}
            <em className="font-semibold text-primary">would miss.</em>
          </h1>
          <p className="mt-4 max-w-md text-muted-foreground text-balance">
            AI code review for your repository that understands your whole codebase, not just the diff.
          </p>

          <div id="sign-in" className="mt-8 w-full max-w-xs">
            {error && (
              <p
                role="alert"
                className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                Sign-in failed. Please try again.
              </p>
            )}
            <GitLabSignIn callbackUrl={redirectTo} />
          </div>

          <ReviewPreview className="mt-14 w-full" />
        </section>

        <section aria-labelledby="how-it-works-heading" className="mt-24 w-full">
          <div className="mx-auto max-w-xl text-center">
            <p className="font-mono text-[0.7rem] tracking-widest text-primary uppercase">How it works</p>
            <h2 id="how-it-works-heading" className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              From connect to review in three steps.
            </h2>
          </div>

          <ol className="mt-10 grid gap-4 sm:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, highlight, description }, i) => (
              <li key={title} className="rounded-xl border border-border bg-card p-5">
                <div className="flex items-center justify-between">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-brand/15 text-primary">
                    <Icon className="size-4.5" aria-hidden />
                  </span>
                  <span className="font-mono text-[0.7rem] tracking-widest text-muted-foreground uppercase">
                    Step {i + 1}
                  </span>
                </div>
                <h3 className="mt-4 font-medium">
                  {title}
                  {highlight && (
                    <>
                      {" "}
                      <em className="font-medium text-primary">{highlight}</em>
                    </>
                  )}
                </h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="features-heading" className="mt-24 w-full">
          <div className="mx-auto max-w-xl text-center">
            <p className="font-mono text-[0.7rem] tracking-widest text-primary uppercase">Features</p>
            <h2 id="features-heading" className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              A careful reviewer on every code change.
            </h2>
          </div>

          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, description }) => (
              <li key={title} className="rounded-xl border border-border bg-card p-5">
                <span className="flex size-9 items-center justify-center rounded-lg bg-brand/15 text-primary">
                  <Icon className="size-4.5" aria-hidden />
                </span>
                <h3 className="mt-4 font-medium">{title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="pricing" aria-labelledby="pricing-heading" className="mt-24 w-full scroll-mt-8">
          <div className="mx-auto max-w-xl text-center">
            <p className="font-mono text-[0.7rem] tracking-widest text-primary uppercase">Pricing</p>
            <h2 id="pricing-heading" className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Start free. Scale when your team does.
            </h2>
            <p className="mt-3 text-muted-foreground text-balance">
              Pick the plan that fits how many repositories you want reviewed.
            </p>
          </div>

          <Pricing />
        </section>

        <section aria-labelledby="faq-heading" className="mt-24 w-full">
          <div className="mx-auto max-w-xl text-center">
            <p className="font-mono text-[0.7rem] tracking-widest text-primary uppercase">FAQ</p>
            <h2 id="faq-heading" className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Questions, answered.
            </h2>
          </div>

          <div className="mx-auto mt-10 max-w-2xl divide-y divide-border rounded-xl border border-border bg-card">
            {FAQS.map(({ question, answer }) => (
              <details key={question} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                  {question}
                  <span aria-hidden className="text-xl leading-none text-muted-foreground transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-2 text-sm text-muted-foreground">{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-6 text-sm text-muted-foreground">
          <span>© {new Date().getFullYear()} CodeOrin</span>
          <nav className="flex gap-4">
            <Link href="/contact" className="hover:text-foreground">
              Contact Us
            </Link>
            <Link href="/privacy" className="hover:text-foreground">
              Privacy Policy
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
