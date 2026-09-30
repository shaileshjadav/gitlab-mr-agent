"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { ChevronsUpDownIcon, FolderGitIcon, LogOutIcon, SettingsIcon } from "lucide-react"
import { signOut } from "next-auth/react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar"
import type { Repository } from "@/lib/repositories"

// Client-side because the active item comes from the current URL.
export function RepositoryMenu({ repositories }: { repositories: Pick<Repository, "id" | "name" | "pathWithNamespace">[] }) {
  const pathname = usePathname()

  return (
    <SidebarMenu>
      {repositories.map((repo) => {
        const href = `/repositories/${repo.id}`
        return (
          <SidebarMenuItem key={repo.id}>
            <SidebarMenuButton
              isActive={pathname === href || pathname.startsWith(`${href}/`)}
              title={repo.pathWithNamespace}
              render={<Link href={href} />}
            >
              <FolderGitIcon />
              <span>{repo.name}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        )
      })}
    </SidebarMenu>
  )
}

export type SidebarUser = { name: string | null; email: string | null; image: string | null }

export function UserMenu({ user }: { user: SidebarUser }) {
  const displayName = user.name ?? user.email ?? "Signed in"

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SidebarMenuButton className="h-12 aria-expanded:bg-sidebar-accent" />}
          >
            <UserAvatar user={user} />
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="truncate font-medium">{displayName}</span>
              {user.email && user.email !== displayName && (
                <span className="truncate text-xs text-sidebar-foreground/70">{user.email}</span>
              )}
            </span>
            <ChevronsUpDownIcon className="ml-auto text-sidebar-foreground/70" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="min-w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="truncate">{displayName}</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem render={<Link href="/repositories/connect" />}>
              <SettingsIcon />
              Manage repositories
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => signOut({ callbackUrl: "/login" })}>
              <LogOutIcon />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

function UserAvatar({ user }: { user: SidebarUser }) {
  const initials = (user.name ?? user.email ?? "?")
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()

  return user.image ? (
    // GitLab avatar URLs are on arbitrary hosts, so a plain <img> rather than next/image.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={user.image} alt="" className="size-8 shrink-0 rounded-md object-cover" />
  ) : (
    <span
      aria-hidden
      className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-xs font-medium text-sidebar-primary-foreground"
    >
      {initials}
    </span>
  )
}
