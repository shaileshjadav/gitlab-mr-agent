import type { Metadata } from "next"
import Link from "next/link"

import { Logo } from "@/components/logo"
import { Button } from "@/components/ui/button"

export const metadata: Metadata = {
  title: "Page not found · CodeOrin",
  robots: { index: false },
}

// Shown (with a 404 status) for any URL that doesn't match a page, with links back into the site.
export default function NotFound() {
  return (
    <div className="flex min-h-svh flex-1 flex-col items-center justify-center bg-background px-4 text-center text-foreground">
      <Link href="/" aria-label="CodeOrin home">
        <Logo size="lg" />
      </Link>
      <p className="mt-10 font-mono text-[0.7rem] tracking-widest text-primary uppercase">404</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Page not found</h1>
      <p className="mt-3 max-w-sm text-muted-foreground text-balance">
        The page you&apos;re looking for doesn&apos;t exist or has moved.
      </p>
      <Button size="lg" className="mt-8 h-10 px-4" render={<Link href="/" />} nativeButton={false}>
        Back to home
      </Button>
      <nav className="mt-6 flex gap-4 text-sm text-muted-foreground">
        <Link href="/contact" className="hover:text-foreground">
          Contact Us
        </Link>
        <Link href="/privacy" className="hover:text-foreground">
          Privacy Policy
        </Link>
      </nav>
    </div>
  )
}
