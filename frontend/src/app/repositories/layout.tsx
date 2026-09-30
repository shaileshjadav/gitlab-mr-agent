import Link from "next/link"

import { AppSidebar } from "@/components/app-sidebar"
import { Logo } from "@/components/logo"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"

export default function RepositoriesLayout({ children }: LayoutProps<"/repositories">) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        {/* On mobile the sidebar is a drawer, so this bar holds its toggle. */}
        <header className="flex items-center gap-2 border-b border-border px-4 py-3 md:hidden">
          <SidebarTrigger />
          <Link href="/repositories" className="text-sm">
            <Logo />
          </Link>
        </header>
        {children}
      </SidebarInset>
    </SidebarProvider>
  )
}
