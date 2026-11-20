import type { Metadata } from "next"
import { Unbounded } from "next/font/google"
import Link from "next/link"
import { redirect } from "next/navigation"
import { cn } from "cn"

import { GitLabSignIn } from "@/components/gitlab-sign-in"
import { ReviewDemo } from "@/components/landing/review-demo"
import { Logo } from "@/components/logo"
import { Pricing } from "@/components/pricing"
import { pageMetadata, SITE_NAME, SITE_URL } from "@/lib/metadata"
import { getAccessToken } from "@/lib/session"

// Display face for the landing page only (headings and big numbers); the app keeps Geist.
const display = Unbounded({ variable: "--font-unbounded", subsets: ["latin"], weight: ["500", "600"] })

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

const NAV = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#pricing", label: "Pricing" },
  { href: "#faq", label: "FAQ" },
]

const STEPS = [
  {
    title: "Connect a GitLab repo",
    description:
      "Sign in with GitLab and choose the projects you want CodeOrin to review. There is nothing to install in your pipeline.",
  },
  {
    title: "CodeOrin reads the whole codebase",
    description:
      "Once a repo is connected, CodeOrin indexes it for semantic search, so every review understands the code around a change.",
  },
  {
    title: "Every code change gets reviewed, automatically",
    description:
      "On each push to a merge request, CodeOrin comments on the exact lines that need attention and writes the change description.",
  },
]

const LANGUAGES = ["TypeScript", "JavaScript", "Python", "Go", "Java", "PHP", "Ruby", "C", "C++"]

const SEVERITIES = [
  { label: "High", tone: "bg-red-400" },
  { label: "Medium", tone: "bg-amber-400" },
  { label: "Low", tone: "bg-sky-400" },
]

const PUSH_EVENTS = ["MR opened", "MR reopened", "New commits pushed"]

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

  // Staged hero entrance, ~100 ms apart (opt-in for motion; see .co-rise in globals.css).
  const rise = (ms: number) => ({ style: { animationDelay: `${ms}ms` } })

  return (
    // `dark` puts the whole landing page on the ink palette; the signed-in app keeps the cream one.
    <div
      className={cn(
        display.variable,
        "co-landing dark relative isolate flex min-h-svh flex-1 flex-col overflow-x-clip bg-background text-foreground",
      )}
    >
      <script
        type="application/ld+json"
        // Escaping "<" stops the JSON from closing the script tag early.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }}
      />
      <div aria-hidden className="co-grain" />
      {/* Sage glow behind the hero demo; decorative only. */}
      <div
        aria-hidden
        className="co-glow pointer-events-none absolute top-24 right-[-10rem] -z-10 size-[44rem] rounded-full bg-brand/20 blur-3xl"
      />

      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground focus:not-sr-only focus:absolute focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      <header className="co-header sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-8 px-4">
          <Link href="/" aria-label="CodeOrin home" className="rounded-md">
            <Logo />
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-1 text-sm text-muted-foreground md:flex">
            {NAV.map(({ href, label }) => (
              <a key={href} href={href} className="rounded-md px-3 py-2 transition-colors hover:text-foreground">
                {label}
              </a>
            ))}
          </nav>
          <div className="ml-auto">
            <GitLabSignIn callbackUrl={redirectTo} variant="outline" className="h-10 px-4" />
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4">
        {/* Hero: outcome-first copy on the left, the product doing its job on the right */}
        <section className="grid items-center gap-12 pt-14 pb-20 sm:pt-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16 lg:pt-24">
          <div>
            <p {...rise(0)} className="co-rise">
              <span className="co-eyebrow inline-flex items-center gap-2 rounded-full bg-card px-3 py-1 shadow-[0_0_0_1px_oklch(1_0_0/0.08)]">
                <span aria-hidden className="size-1.5 rounded-full bg-brand" />
                AI code review agent for GitLab
              </span>
            </p>
            <h1
              {...rise(100)}
              className="co-rise mt-6 font-display text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[3.5rem]"
            >
              See what your reviewers <span className="text-primary">would miss.</span>
            </h1>
            <p {...rise(200)} className="co-rise co-lead max-w-lg text-lg">
              CodeOrin reviews every GitLab merge request with your whole codebase in context, ranks bugs and security
              issues by severity, and writes the MR description, so your team reviews what matters.
            </p>

            <div {...rise(300)} className="co-rise mt-8 max-w-xs" id="sign-in">
              {error && (
                <p
                  role="alert"
                  className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  Sign-in failed. Try again, or contact us if it keeps happening.
                </p>
              )}
              <GitLabSignIn callbackUrl={redirectTo} className="h-11 w-full text-base" />
            </div>

            {/* Proof under the call to action: facts about the product, not invented metrics */}
            <ul {...rise(400)} className="co-rise mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
              <li>Free for one project</li>
              <li>Reviews start on every push</li>
              <li>Comments on the exact line</li>
            </ul>
          </div>

          <ReviewDemo />
        </section>

        {/* How it works: the heading sticks while the three steps scroll past (stacks on phones) */}
        <section
          id="how-it-works"
          aria-labelledby="how-it-works-heading"
          className="grid gap-10 py-20 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
        >
          <div className="co-reveal lg:sticky lg:top-28 lg:self-start">
            <p className="co-eyebrow">How it works</p>
            <h2 id="how-it-works-heading" className="co-h2">
              From connect to review in three steps.
            </h2>
            <p className="co-lead max-w-sm">
              Set it up once. After that, reviews arrive on their own, on every merge request in the projects you pick.
            </p>
          </div>
          <ol className="grid gap-4">
            {STEPS.map(({ title, description }, i) => (
              <li key={title} className="co-tile co-reveal flex gap-5 sm:p-8">
                <span aria-hidden className="font-display text-3xl font-medium text-primary tabular-nums">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3 className="text-lg">{title}</h3>
                  <p>{description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Features as a bento: tiles show their feature instead of an icon standing in for it */}
        <section id="features" aria-labelledby="features-heading" className="py-20">
          <div className="co-reveal max-w-2xl">
            <p className="co-eyebrow">Features</p>
            <h2 id="features-heading" className="co-h2">
              A careful reviewer on every code change.
            </h2>
          </div>

          <ul className="mt-10 grid gap-4 md:grid-cols-6">
            <li className="co-tile co-reveal md:col-span-4">
              <h3>Repo-aware context</h3>
              <p className="max-w-md">
                Your codebase is indexed for semantic search, so every review sees the code a change touches: the
                functions it calls and the places that call it, not just the diff.
              </p>
              <div aria-hidden className="mt-6 flex flex-wrap items-center gap-2 text-xs">
                <span className="co-chip bg-brand text-brand-foreground">getDisplayName()</span>
                <span className="text-muted-foreground">called from</span>
                <span className="co-chip">app/header.tsx</span>
                <span className="co-chip">invite.service.ts</span>
                <span className="co-chip">audit-log.ts</span>
              </div>
            </li>
            <li className="co-tile co-reveal md:col-span-2">
              <h3>Severity you can triage</h3>
              <p>Bugs, security issues, breaking changes and performance concerns, each ranked.</p>
              <ul className="mt-6 flex flex-wrap gap-2">
                {SEVERITIES.map(({ label, tone }) => (
                  <li key={label} className="co-chip">
                    <span aria-hidden className={cn("size-1.5 rounded-full", tone)} />
                    {label}
                  </li>
                ))}
              </ul>
            </li>
            <li className="co-tile co-reveal md:col-span-2">
              <h3>Inline MR comments</h3>
              <p>Findings are anchored to the exact file and line, right where your team already reviews.</p>
            </li>
            <li className="co-tile co-reveal md:col-span-2">
              <h3>MR descriptions, written</h3>
              <p>A structured summary of each change: what it does, database changes, and release notes.</p>
            </li>
            <li className="co-tile co-reveal md:col-span-2">
              <h3>Reviews on every push</h3>
              <p>A webhook starts a review on each of these events. Nothing to trigger by hand.</p>
              <ul className="mt-4 flex flex-wrap gap-2">
                {PUSH_EVENTS.map((event) => (
                  <li key={event} className="co-chip">
                    {event}
                  </li>
                ))}
              </ul>
            </li>
            <li className="co-tile co-reveal md:col-span-6 md:flex md:items-center md:gap-10">
              <div className="md:w-72 md:shrink-0">
                <h3>Polyglot by default</h3>
                <p>Parsed into functions and classes, so reviews follow real code structure.</p>
              </div>
              <ul className="mt-4 flex flex-wrap gap-2 md:mt-0">
                {LANGUAGES.map((language) => (
                  <li key={language} className="co-chip">
                    {language}
                  </li>
                ))}
              </ul>
            </li>
          </ul>
        </section>

        <section id="pricing" aria-labelledby="pricing-heading" className="py-20">
          <div className="co-reveal max-w-2xl">
            <p className="co-eyebrow">Pricing</p>
            <h2 id="pricing-heading" className="co-h2">
              Start free. Scale when your team does.
            </h2>
            <p className="co-lead">Move the sliders to see which plan fits how much code your team ships.</p>
          </div>

          <Pricing />
        </section>

        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="grid gap-10 py-20 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
        >
          <div className="co-reveal lg:sticky lg:top-28 lg:self-start">
            <p className="co-eyebrow">FAQ</p>
            <h2 id="faq-heading" className="co-h2">
              Questions, answered.
            </h2>
            <p className="co-lead max-w-sm">
              Something else on your mind?{" "}
              <Link href="/contact" className="text-primary underline-offset-4 hover:underline">
                Ask us directly
              </Link>
              .
            </p>
          </div>

          <div className="co-tile co-reveal divide-y divide-border p-0">
            {FAQS.map(({ question, answer }) => (
              <details key={question} className="co-faq group px-6 py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                  {question}
                  <span
                    aria-hidden
                    className="text-xl leading-none text-muted-foreground transition-transform duration-200 group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm text-pretty text-muted-foreground">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Closing band: one primary action */}
        <section aria-labelledby="cta-heading" className="pt-10 pb-24">
          <div className="co-tile co-reveal overflow-hidden px-6 py-14 text-center sm:px-12">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 -bottom-40 mx-auto size-[30rem] rounded-full bg-brand/25 blur-3xl"
            />
            <h2 id="cta-heading" className="co-h2 relative mx-auto max-w-2xl">
              Put a careful reviewer on your next merge request.
            </h2>
            <p className="co-lead relative mx-auto max-w-md">
              Connect a GitLab project in a minute. The free plan covers one project and five reviews a month.
            </p>
            <div className="relative mx-auto mt-8 max-w-xs">
              <GitLabSignIn callbackUrl={redirectTo} className="h-11 w-full text-base" />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm text-muted-foreground">
          <span>© {new Date().getFullYear()} CodeOrin</span>
          <nav aria-label="Footer" className="flex gap-2">
            <Link href="/contact" className="rounded-md px-2 py-2 hover:text-foreground">
              Contact Us
            </Link>
            <Link href="/privacy" className="rounded-md px-2 py-2 hover:text-foreground">
              Privacy Policy
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
