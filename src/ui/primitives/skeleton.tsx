"use client"

import * as React from "react"
import { Skeleton as HeroSkeleton } from "@heroui/react"
import { cn } from "@/ui/lib/cn"

// HeroUI Skeleton, kept on the pulse animation and neutral fill the loading states already used.
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <HeroSkeleton data-slot="skeleton" animationType="pulse" className={cn("rounded-md bg-default", className)} {...props} />
}

export { Skeleton }
