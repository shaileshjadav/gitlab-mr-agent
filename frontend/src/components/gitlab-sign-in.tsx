"use client"

import { ChevronDownIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000"

// Placeholder until the backend exposes a GitLab OAuth route.
const GITLAB_AUTH_URL = `${API_URL}/api/auth/gitlab`

function GitLabIcon(props: React.ComponentProps<"svg">) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="m23.6 9.593-.033-.086L20.3.98a.851.851 0 0 0-.336-.405.875.875 0 0 0-1 .054.875.875 0 0 0-.29.44L16.47 7.818H7.537L5.333 1.07a.857.857 0 0 0-.29-.441.875.875 0 0 0-1-.054.859.859 0 0 0-.336.405L.433 9.502l-.032.086a6.066 6.066 0 0 0 2.012 7.01l.01.009.03.021 4.977 3.727 2.462 1.863 1.5 1.132a1.008 1.008 0 0 0 1.22 0l1.499-1.132 2.461-1.863 5.006-3.75.013-.01a6.068 6.068 0 0 0 2.01-7.002Z" />
    </svg>
  )
}

export function GitLabSignIn() {
  return (
    <div className="flex w-full">
      <Button
        variant="outline"
        size="lg"
        className="h-10 flex-1 rounded-r-none border-r-0"
        nativeButton={false}
        render={<a href={GITLAB_AUTH_URL} />}
      >
        <GitLabIcon className="text-[#FC6D26]" />
        Continue with GitLab
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="icon-lg"
              className="h-10 w-10 rounded-l-none"
              aria-label="More GitLab sign-in options"
            />
          }
        >
          <ChevronDownIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem render={<a href={GITLAB_AUTH_URL} />}>
            GitLab.com
          </DropdownMenuItem>
          <DropdownMenuItem
            render={<a href={`${GITLAB_AUTH_URL}?instance=self-managed`} />}
          >
            Self-managed GitLab
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
