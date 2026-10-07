"use client"

import * as React from "react"
import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cn } from "cn"
import { PanelLeftIcon } from "lucide-react"
import { usePathname } from "next/navigation"

import { Button } from "@/components/ui/button"

// Only the mobile drawer has open/closed state; from `md` up the sidebar is always shown.
type SidebarContextValue = {
  openMobile: boolean
  setOpenMobile: (open: boolean) => void
}

const SidebarContext = React.createContext<SidebarContextValue | null>(null)

function useSidebar() {
  const context = React.useContext(SidebarContext)
  if (!context) throw new Error("useSidebar must be used within a SidebarProvider.")
  return context
}

function SidebarProvider({ className, children, ...props }: React.ComponentProps<"div">) {
  const [openMobile, setOpenMobile] = React.useState(false)
  const pathname = usePathname()

  // Close the drawer once a link in it has navigated somewhere.
  const [lastPathname, setLastPathname] = React.useState(pathname)
  if (pathname !== lastPathname) {
    setLastPathname(pathname)
    setOpenMobile(false)
  }

  React.useEffect(() => {
    if (!openMobile) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMobile(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [openMobile])

  const value = React.useMemo(() => ({ openMobile, setOpenMobile }), [openMobile])

  return (
    <SidebarContext.Provider value={value}>
      <div data-slot="sidebar-wrapper" className={cn("flex min-h-svh w-full", className)} {...props}>
        {children}
      </div>
    </SidebarContext.Provider>
  )
}

function Sidebar({ className, children, ...props }: React.ComponentProps<"aside">) {
  const { openMobile, setOpenMobile } = useSidebar()

  return (
    <>
      {openMobile && (
        <div
          data-slot="sidebar-backdrop"
          aria-hidden
          onClick={() => setOpenMobile(false)}
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
        />
      )}
      <aside
        data-slot="sidebar"
        data-mobile-open={openMobile || undefined}
        className={cn(
          // Hidden (display: none, so out of the tab order) on mobile until opened as a drawer.
          "z-50 hidden w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground",
          "data-mobile-open:fixed data-mobile-open:inset-y-0 data-mobile-open:left-0 data-mobile-open:flex data-mobile-open:shadow-lg",
          "md:sticky md:top-0 md:flex md:h-svh",
          className,
        )}
        {...props}
      >
        {children}
      </aside>
    </>
  )
}

function SidebarTrigger({ className, onClick, ...props }: React.ComponentProps<typeof Button>) {
  const { openMobile, setOpenMobile } = useSidebar()

  return (
    <Button
      data-slot="sidebar-trigger"
      variant="ghost"
      size="icon-sm"
      aria-label="Toggle sidebar"
      aria-expanded={openMobile}
      className={cn("md:hidden", className)}
      onClick={(event) => {
        onClick?.(event)
        setOpenMobile(!openMobile)
      }}
      {...props}
    >
      <PanelLeftIcon />
    </Button>
  )
}

// The page area next to the sidebar.
function SidebarInset({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-inset" className={cn("flex min-w-0 flex-1 flex-col", className)} {...props} />
}

function SidebarHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-header" className={cn("flex flex-col gap-2 p-3", className)} {...props} />
}

function SidebarContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-content"
      className={cn("flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto", className)}
      {...props}
    />
  )
}

function SidebarFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-footer"
      className={cn("flex flex-col gap-2 border-t border-sidebar-border p-2", className)}
      {...props}
    />
  )
}

function SidebarGroup({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-group" className={cn("relative flex flex-col p-2", className)} {...props} />
}

function SidebarGroupLabel({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-group-label"
      className={cn("flex h-8 items-center px-2 text-xs font-medium text-sidebar-foreground/70", className)}
      {...props}
    />
  )
}

// Small icon button at the right of a group label, e.g. "add".
function SidebarGroupAction({ className, render, ...props }: useRender.ComponentProps<"button">) {
  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(
      {
        className: cn(
          "absolute top-3.5 right-3 flex size-6 items-center justify-center rounded-md text-sidebar-foreground/70 outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring [&>svg]:size-4",
          className,
        ),
      },
      props,
    ),
    render,
    state: { slot: "sidebar-group-action" },
  })
}

function SidebarMenu({ className, ...props }: React.ComponentProps<"ul">) {
  return <ul data-slot="sidebar-menu" className={cn("flex flex-col gap-0.5", className)} {...props} />
}

function SidebarMenuItem({ className, ...props }: React.ComponentProps<"li">) {
  return <li data-slot="sidebar-menu-item" className={cn("relative", className)} {...props} />
}

// Renders a <button> by default; pass `render={<Link href=… />}` to make it a link.
function SidebarMenuButton({
  className,
  isActive = false,
  render,
  ...props
}: useRender.ComponentProps<"button"> & { isActive?: boolean }) {
  return useRender({
    defaultTagName: "button",
    props: mergeProps<"button">(
      {
        className: cn(
          "flex h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-sm outline-none transition-colors",
          "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring",
          "data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground",
          "[&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0",
          className,
        ),
        "aria-current": isActive ? "page" : undefined,
        // @ts-expect-error data attributes aren't in the button prop types
        "data-active": isActive || undefined,
      },
      props,
    ),
    render,
    state: { slot: "sidebar-menu-button", active: isActive },
  })
}

export {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
}
