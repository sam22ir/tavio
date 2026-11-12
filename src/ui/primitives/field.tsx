"use client"

import * as React from "react"
import { cn } from "@/ui/lib/cn"
import { Label } from "@/ui/primitives/label"

// Label + control pair: the first element child (Input, Textarea, date Input, ...) is given the generated id that its Label points at,
// so clicking the label focuses it. Any other children (hints, error text) render after it untouched.
// Safe to use from server components (children are plain elements, no render prop). Do not use it for Select (it has its own
// `label` prop) or Checkbox (use `<Input type="checkbox" label=...>`).
function Field({ label, className, children }: { label: React.ReactNode; className?: string; children: React.ReactNode }) {
  const id = React.useId()
  const nodes = React.Children.toArray(children)
  const target = nodes.findIndex((child) => React.isValidElement<{ id?: string }>(child) && child.props.id === undefined)
  const items = nodes.map((child, i) =>
    i === target && React.isValidElement<{ id?: string }>(child) ? React.cloneElement(child, { id }) : child
  )
  return (
    <div data-slot="field" className={cn("flex flex-col gap-1 text-sm", className)}>
      <Label htmlFor={id}>{label}</Label>
      {items}
    </div>
  )
}

export { Field }
