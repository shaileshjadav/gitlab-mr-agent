import Link from "next/link"

import { SignOutButton } from "@/components/sign-out-button"

export function AppHeader() {
  return (
    <header className="flex items-center justify-between border-b border-border px-4 py-3 sm:px-8">
      <Link href="/repositories" className="text-sm font-semibold">
        MR Agent
      </Link>
      <SignOutButton />
    </header>
  )
}
