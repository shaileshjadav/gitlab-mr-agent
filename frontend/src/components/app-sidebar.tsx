import Link from "next/link"
import { getServerSession } from "next-auth"
import { LayoutListIcon, PlusIcon } from "lucide-react"

import { RepositoryMenu, UserMenu } from "@/components/app-sidebar-items"
import { Logo } from "@/components/logo"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { authOptions } from "@/lib/auth"
import { getRepositories, type Repository } from "@/lib/repositories"
import { getAccessToken } from "@/lib/session"

// App navigation: connected repositories, and the signed-in user at the bottom.
// Load failures only empty the list; the page itself shows the error or redirects to sign-in.
export async function AppSidebar() {
  const [session, token] = await Promise.all([getServerSession(authOptions), getAccessToken()])

  let repositories: Repository[] = []
  let loadError = false
  if (token) {
    try {
      repositories = await getRepositories(token)
    } catch {
      // Already logged by the api interceptor.
      loadError = true
    }
  }

  return (
    // `dark` gives the sidebar the ink palette, as a solid panel beside the cream content.
    <Sidebar className="dark">
      <SidebarHeader>
        <Link href="/repositories" className="px-2 py-1 text-sm">
          <Logo />
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton render={<Link href="/repositories" />}>
                <LayoutListIcon />
                <span>All repositories</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Repositories</SidebarGroupLabel>
          <SidebarGroupAction render={<Link href="/repositories/connect" />} aria-label="Manage repositories">
            <PlusIcon />
          </SidebarGroupAction>
          {loadError ? (
            <p className="px-2 py-1 text-xs text-sidebar-foreground/70">Couldn&apos;t load repositories.</p>
          ) : repositories.length === 0 ? (
            <p className="px-2 py-1 text-xs text-sidebar-foreground/70">No repositories connected yet.</p>
          ) : (
            <RepositoryMenu
              repositories={repositories.map(({ id, name, pathWithNamespace }) => ({ id, name, pathWithNamespace }))}
            />
          )}
        </SidebarGroup>
      </SidebarContent>

      {session?.user && (
        <SidebarFooter>
          <UserMenu
            user={{
              name: session.user.name ?? null,
              email: session.user.email ?? null,
              image: session.user.image ?? null,
            }}
          />
        </SidebarFooter>
      )}
    </Sidebar>
  )
}
