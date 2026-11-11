"use client"

import * as React from "react"
import { Chip } from "@heroui/react"
import { chipVariants } from "@heroui/styles"
import { Slot } from "radix-ui"
import { cn } from "@/ui/lib/cn"

type Variant = "default" | "secondary" | "destructive" | "outline" | "ghost" | "link"

// Soft pastel chips, as in the design references.
const CHIP = {
  default: { color: "accent", variant: "soft" },
  secondary: { color: "default", variant: "soft" },
  destructive: { color: "danger", variant: "soft" },
  outline: { color: "default", variant: "tertiary" },
  ghost: { color: "default", variant: "tertiary" },
  link: { color: "accent", variant: "tertiary" },
} as const

const EXTRA = "w-fit shrink-0 whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3"

/** Chip classes for a badge variant. Only needed for asChild (a link rendered as a chip). */
function badgeVariants({ variant }: { variant?: Variant | null } = {}) {
  const chip = CHIP[variant ?? "default"]
  return cn(chipVariants({ color: chip.color, variant: chip.variant, size: "sm" }).base(), EXTRA)
}

// Client wrapper: HeroUI's Chip is a context-based client component. Server pages can still render <Badge>.
function Badge({
  className,
  variant = "default",
  asChild = false,
  children,
  ...props
}: Omit<React.ComponentProps<"span">, "color"> & { variant?: Variant | null; asChild?: boolean }) {
  if (asChild) {
    return (
      <Slot.Root data-slot="badge" data-variant={variant} className={cn(badgeVariants({ variant }), className)} {...props}>
        {children}
      </Slot.Root>
    )
  }
  const chip = CHIP[variant ?? "default"]
  return (
    <Chip
      data-slot="badge"
      data-variant={variant}
      color={chip.color}
      variant={chip.variant}
      size="sm"
      className={cn(EXTRA, className)}
      {...props}
    >
      {children}
    </Chip>
  )
}

export { Badge, badgeVariants }
