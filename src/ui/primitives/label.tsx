"use client"

import * as React from "react"
import { Label as HeroLabel } from "@heroui/react"
import { cn } from "@/ui/lib/cn"

// HeroUI's Label is React Aria's <Label>: a plain <label> (htmlFor and the rest are forwarded). Standalone, so no required asterisk is added.
function Label({ className, ...props }: React.ComponentProps<"label">) {
  return (
    <HeroLabel
      data-slot="label"
      className={cn("flex items-center gap-2 text-sm leading-none font-medium select-none peer-disabled:cursor-not-allowed peer-disabled:opacity-50", className)}
      {...props}
    />
  )
}

export { Label }
