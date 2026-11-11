"use client"

import * as React from "react"
import { Label, Meter as HeroMeter, ProgressBar as HeroProgressBar } from "@heroui/react"

// HeroUI ProgressBar (task progress, indeterminate allowed) and Meter (a measure within a range, e.g. stock level or quota).
// Both take the React Aria props (value, minValue, maxValue, formatOptions, aria-label, ...) plus HeroUI's color and size.
// `label` renders a visible label; `showValue` renders the formatted value. Without a label, pass aria-label.

// trackClassName / fillClassName reach the Track and Fill parts (e.g. a thinner, fully rounded bar).
type BarExtras = { label?: React.ReactNode; showValue?: boolean; trackClassName?: string; fillClassName?: string }
type ProgressProps = React.ComponentProps<typeof HeroProgressBar> & BarExtras
type MeterProps = React.ComponentProps<typeof HeroMeter> & BarExtras

function Progress({ label, showValue, trackClassName, fillClassName, children, ...props }: ProgressProps) {
  return (
    <HeroProgressBar data-slot="progress" {...props}>
      {(renderProps) => (
        <>
          {label ? <Label>{label}</Label> : null}
          {showValue ? <HeroProgressBar.Output /> : null}
          <HeroProgressBar.Track className={trackClassName}>
            <HeroProgressBar.Fill className={fillClassName} />
          </HeroProgressBar.Track>
          {typeof children === "function" ? children(renderProps) : children}
        </>
      )}
    </HeroProgressBar>
  )
}

function Meter({ label, showValue, trackClassName, fillClassName, children, ...props }: MeterProps) {
  return (
    <HeroMeter data-slot="meter" {...props}>
      {(renderProps) => (
        <>
          {label ? <Label>{label}</Label> : null}
          {showValue ? <HeroMeter.Output /> : null}
          <HeroMeter.Track className={trackClassName}>
            <HeroMeter.Fill className={fillClassName} />
          </HeroMeter.Track>
          {typeof children === "function" ? children(renderProps) : children}
        </>
      )}
    </HeroMeter>
  )
}

export { Progress, Meter }
export type { ProgressProps, MeterProps }
