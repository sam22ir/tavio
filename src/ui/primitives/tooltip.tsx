"use client"

import * as React from "react"
import { Tooltip as HeroTooltip } from "@heroui/react"

type TooltipProps = {
  /** Tooltip text or node. */
  content: React.ReactNode
  /** The trigger. Must be focusable and forward its ref (a button or link); set `wrapChildren` for anything else. */
  children: React.ReactNode
  placement?: React.ComponentProps<typeof HeroTooltip.Content>["placement"]
  /** Milliseconds before showing; defaults to HeroUI's tooltip delay. */
  delay?: number
  closeDelay?: number
  showArrow?: boolean
  className?: string
  /** Wrap the children in HeroUI's focusable Tooltip.Trigger (a role="button" div) for icons, text and other non-focusable content. */
  wrapChildren?: boolean
}

function Tooltip({ content, children, placement, delay, closeDelay, showArrow, className, wrapChildren = false }: TooltipProps) {
  return (
    <HeroTooltip delay={delay} closeDelay={closeDelay}>
      {wrapChildren ? <HeroTooltip.Trigger>{children}</HeroTooltip.Trigger> : children}
      <HeroTooltip.Content placement={placement} showArrow={showArrow} className={className}>
        {showArrow ? <HeroTooltip.Arrow /> : null}
        {content}
      </HeroTooltip.Content>
    </HeroTooltip>
  )
}

export { Tooltip }
export type { TooltipProps }
