"use client"

import * as React from "react"
import { Label, Meter as HeroMeter, ProgressBar as HeroProgressBar } from "@heroui/react"

// HeroUI ProgressBar (task progress, indeterminate allowed) and Meter (a measure within a range, e.g. stock level or quota).
// Both take the React Aria props (value, minValue, maxValue, formatOptions, aria-label, ...) plus HeroUI's color and size.
// `label` renders a visible label; `showValue` renders the formatted value. Without a label, pass aria-label.

type ProgressProps = React.ComponentProps<typeof HeroProgressBar> & { label?: React.ReactNode; showValue?: boolean }
type MeterProps = React.ComponentProps<typeof HeroMeter> & { label?: React.ReactNode; showValue?: boolean }

function Progress({ label, showValue, children, ...props }: ProgressProps) {
  return (
    <HeroProgressBar data-slot="progress" {...props}>
      {(renderProps) => (
        <>
          {label ? <Label>{label}</Label> : null}
          {showValue ? <HeroProgressBar.Output /> : null}
          <HeroProgressBar.Track>
            <HeroProgressBar.Fill />
          </HeroProgressBar.Track>
          {typeof children === "function" ? children(renderProps) : children}
        </>
      )}
    </HeroProgressBar>
  )
}

function Meter({ label, showValue, children, ...props }: MeterProps) {
  return (
    <HeroMeter data-slot="meter" {...props}>
      {(renderProps) => (
        <>
          {label ? <Label>{label}</Label> : null}
          {showValue ? <HeroMeter.Output /> : null}
          <HeroMeter.Track>
            <HeroMeter.Fill />
          </HeroMeter.Track>
          {typeof children === "function" ? children(renderProps) : children}
        </>
      )}
    </HeroMeter>
  )
}

export { Progress, Meter }
export type { ProgressProps, MeterProps }
