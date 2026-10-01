import { ScanEyeIcon } from "lucide-react"
import { cn } from "cn"

// CodeRoboAI mark + wordmark. `size="lg"` is for the login page; the default suits nav bars.
export function Logo({ size = "default", className }: { size?: "default" | "lg"; className?: string }) {
  const large = size === "lg"

  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", large && "gap-2.5 text-xl", className)}>
      <span
        aria-hidden
        className={cn(
          "flex items-center justify-center rounded-md bg-brand text-brand-foreground",
          large ? "size-9 rounded-lg" : "size-6",
        )}
      >
        <ScanEyeIcon className={large ? "size-5" : "size-4"} />
      </span>
      CodeRoboAI
    </span>
  )
}
