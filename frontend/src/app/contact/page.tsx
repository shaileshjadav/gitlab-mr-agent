import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeftIcon } from "lucide-react"

import { ContactForm } from "@/components/contact-form"
import { Logo } from "@/components/logo"
import { pageMetadata } from "@/lib/metadata"

export const metadata: Metadata = pageMetadata({
  title: "Contact Us · CodeOrin",
  description: "Questions about CodeOrin, plans or your data? Send us a message and we'll reply by email.",
  path: "/contact",
})

// Public page (left out of proxy.ts's sign-in matcher), linked from the home page footer.
export default function ContactPage() {
  return (
    <div className="flex min-h-svh flex-1 flex-col bg-background text-foreground">
      <header className="mx-auto flex w-full max-w-xl items-center justify-between px-4 pt-8">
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

      <main className="mx-auto w-full max-w-xl flex-1 px-4 pt-12 pb-20">
        <p className="font-mono text-[0.7rem] tracking-widest text-primary uppercase">Contact</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Get in touch</h1>
        <p className="mt-3 text-muted-foreground">
          Questions about CodeOrin, a custom plan or your data? Send us a message and we&apos;ll reply by email.
        </p>

        <div className="mt-8">
          <ContactForm />
        </div>
      </main>
    </div>
  )
}
