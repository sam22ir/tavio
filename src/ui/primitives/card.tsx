"use client"

import * as React from "react"
import { Card as HeroCard } from "@heroui/react"
import { cn } from "@/ui/lib/cn"

// Real HeroUI Card (compound parts) in a client wrapper: the parts read the Card's context, and server pages can't dot into
// a client module. The extra classes keep the layout this app had (grid header, block content, div title and description)
// on top of HeroUI's own part classes.

type DivProps = Omit<React.ComponentProps<"div">, "color">

function Card({ className, children, ...props }: DivProps) {
  return (
    <HeroCard
      variant="default"
      className={cn(
        "gap-6 rounded-[24px] border-0 py-6 text-card-foreground shadow-[0_1px_2px_rgb(20_23_28/0.04),0_8px_24px_-12px_rgb(20_23_28/0.1)]",
        className
      )}
      {...props}
    >
      {children}
    </HeroCard>
  )
}

function CardHeader({ className, ...props }: DivProps) {
  return (
    <HeroCard.Header
      className={cn(
        "@container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-2 px-6 has-data-[slot=card-action]:grid-cols-[1fr_auto] [.border-b]:pb-6",
        className
      )}
      {...props}
    />
  )
}

// HeroUI renders h3/p here; a div keeps the previous markup (a <p> would reject block children).
const asDiv = (props: React.ComponentProps<"div">) => <div {...props} />

function CardTitle({ className, ...props }: DivProps) {
  return (
    <HeroCard.Title
      render={asDiv}
      className={cn("text-[length:inherit] leading-none font-semibold", className)}
      {...props}
    />
  )
}

function CardDescription({ className, ...props }: DivProps) {
  return <HeroCard.Description render={asDiv} className={cn("text-sm text-muted", className)} {...props} />
}

// HeroUI has no card action slot: a plain div placed in the header grid.
function CardAction({ className, ...props }: DivProps) {
  return (
    <div
      data-slot="card-action"
      className={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: DivProps) {
  return <HeroCard.Content className={cn("block flex-none px-6", className)} {...props} />
}

function CardFooter({ className, ...props }: DivProps) {
  return <HeroCard.Footer className={cn("flex items-center px-6 [.border-t]:pt-6", className)} {...props} />
}

export {
  Card,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
}
