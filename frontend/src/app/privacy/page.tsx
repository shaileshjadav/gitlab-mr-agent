import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeftIcon } from "lucide-react"

import { Logo } from "@/components/logo"
import { pageMetadata } from "@/lib/metadata"

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy · CodeOrin",
  description: "How CodeOrin collects, uses and protects your data when it reviews your GitLab merge requests.",
  path: "/privacy",
})

const LAST_UPDATED = "23 October 2026"

const SECTIONS: { title: string; body: React.ReactNode }[] = [
  {
    title: "Who we are and what this policy covers",
    body: (
      <p>
        CodeOrin (&ldquo;we&rdquo;, &ldquo;us&rdquo;) is an AI code review agent for GitLab merge requests, available
        at <a href="https://www.codeorin.si">www.codeorin.si</a>. This policy explains what personal data we collect
        when you use our website and service, why we collect it, and how you can control it.
      </p>
    ),
  },
  {
    title: "Data we collect",
    body: (
      <ul>
        <li>
          <strong>GitLab account details.</strong> When you sign in with GitLab we receive your GitLab user ID,
          username, name, email address and avatar URL, and we record when you last signed in.
        </li>
        <li>
          <strong>Repository data.</strong> For the repositories you connect, we store their name, path, URL, default
          branch and visibility. We add the CodeOrin bot user to each connected repository as a Developer member, and
          a webhook so we are told when merge requests change. Reviews run as the bot, not as you, and you can remove
          the bot or the webhook from your GitLab project settings at any time.
        </li>
        <li>
          <strong>Source code and merge requests.</strong> To review a change we read the repository&rsquo;s code and
          the merge request diff. We split the code into functions and classes so
          reviews understand your whole codebase.
        </li>
        <li>
          <strong>Usage analytics.</strong> We use analytics to understand how visitors use our website, such
          as which pages are viewed. Analytics sets cookies and collects information like your device,
          browser and approximate location.
        </li>
      </ul>
    ),
  },
  {
    title: "How we use your data",
    body: (
      <ul>
        <li>To sign you in and show you your repositories.</li>
        <li>To index connected repositories and review their merge requests, posting comments and descriptions to GitLab.</li>
        <li>To contact you about the plan you joined the waitlist for.</li>
        <li>To keep the service secure, fix problems and improve it.</li>
      </ul>
    ),
  },
  {
    title: "AI processing and third parties",
    body: (
      <>
        <p>We share data only with the providers that help us run CodeOrin:</p>
        <ul>
          <li>
            <strong>GitLab</strong>: to sign you in, read your repositories and post review comments.
          </li>
          <li>
            <strong>OpenAI</strong>: which processes code and diffs through its API to generate reviews, descriptions
            and embeddings. Under OpenAI&rsquo;s API terms, this data is not used to train its models.
          </li>
          <li>
            <strong>Hosting and infrastructure providers</strong>: which host our servers, database and search index.
          </li>
          <li>
            <strong>Analytics</strong>:  for website usage statistics.
          </li>
        </ul>
        <p>We do not sell your personal data or your code.</p>
      </>
    ),
  },
  {
    title: "Your rights and choices",
    body: (
      <>
        <p>
          You can see, correct, export or delete your data, and you can stop CodeOrin&rsquo;s access to your code at
          any time.
        </p>
        <ul>
          <li>
            <strong>Disconnect a project.</strong> Remove it in CodeOrin settings. We stop reviewing it and delete its
            index.
          </li>
          <li>
            <strong>Revoke access.</strong> Remove CodeOrin from your GitLab account&rsquo;s authorised applications.
            This stops all access immediately.
          </li>
          <li>
            <strong>Delete your account.</strong> Ask us through our <Link href="/contact">contact form</Link>, and we
            will delete your account data.
          </li>
          <li>
            <strong>Access and portability.</strong> Ask for a copy of the personal data we hold about you.
          </li>
          <li>
            <strong>Correction.</strong> Ask us to fix inaccurate data.
          </li>
          <li>
            <strong>Objection and restriction.</strong> Object to processing based on our legitimate interests, or ask
            us to limit it.
          </li>
          <li>
            <strong>Withdraw consent.</strong> Unsubscribe from marketing emails using the link in each email.
          </li>
          <li>
            <strong>Grievance and nomination (India).</strong> Raise a grievance with us, and nominate someone to
            exercise your rights on your behalf if you are unable to do so yourself.
          </li>
        </ul>
        <p>
          To make any of these requests, send us a message through our <Link href="/contact">contact form</Link>.
        </p>
      </>
    ),
  },
  {
    title: "Contact",
    body: (
      <p>
        Questions about this policy or your data? <Link href="/contact">Contact us</Link> and we&rsquo;ll reply by
        email.
      </p>
    ),
  },
]

// Public page (left out of proxy.ts's sign-in matcher), linked from the home page footer.
export default function PrivacyPage() {
  return (
    <div className="flex min-h-svh flex-1 flex-col bg-background text-foreground">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 pt-8">
        <Link
          href="/"
          className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" />
          Back
        </Link>
        <Link href="/" aria-label="CodeOrin home">
          <Logo />
        </Link>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-12 pb-20">
        <p className="font-mono text-[0.7rem] tracking-widest text-primary uppercase">Legal</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Privacy Policy</h1>
        <p className="mt-3 text-sm text-muted-foreground">Last updated: {LAST_UPDATED}</p>

        {/* Element styles for the section bodies, so each body stays plain JSX */}
        <div className="mt-10 space-y-10 text-muted-foreground [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_li]:mt-2 [&_p+p]:mt-3 [&_p+ul]:mt-3 [&_strong]:font-medium [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ul+p]:mt-3">
          {SECTIONS.map(({ title, body }) => (
            <section key={title}>
              <h2 className="text-lg font-semibold text-foreground">{title}</h2>
              <div className="mt-3 leading-relaxed">{body}</div>
            </section>
          ))}
        </div>
      </main>
    </div>
  )
}
