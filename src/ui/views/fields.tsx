"use client"

import * as React from "react"
import type { FieldDef } from "@/core/entities/types"
import { Input } from "@/ui/primitives/input"
import { Label } from "@/ui/primitives/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/primitives/select"
import { Textarea } from "@/ui/primitives/textarea"

export interface FieldOptionItem {
  value: string
  label: string
}

export interface FieldWidgetProps {
  field: FieldDef
  label: string
  defaultValue?: unknown
  error?: string
  options?: readonly FieldOptionItem[]
}

const INPUT_TYPES: Partial<Record<FieldDef["type"], string>> = {
  email: "email",
  phone: "tel",
  number: "number",
  money: "text",
  date: "date",
  datetime: "datetime-local",
}

function toInputValue(v: unknown): string {
  if (v === null || v === undefined) return ""
  if (v instanceof Date) return v.toISOString().slice(0, 16)
  return String(v)
}

/** One labelled form control for a field definition. Every control submits through FormData under `field.name` (select/relation: the option value; boolean: "on" when checked, absent otherwise). */
export function FieldWidget({ field, label, defaultValue, error, options }: FieldWidgetProps) {
  const id = React.useId()
  const errorId = `${id}-error`
  const describedBy = error ? errorId : undefined
  const required = field.required || undefined
  const name = field.name

  // Select/relation: HeroUI draws the required asterisk itself (CSS ::after on its Label, `text-danger`), so it gets the bare label.
  // The separate Label below (text, date, ...) has no such mark, so it adds the same asterisk here, in the same style.
  const labelContent = (
    <>
      {label}
      {required ? (
        <span aria-hidden="true" data-slot="required-mark" className="ms-0.5 text-danger">
          *
        </span>
      ) : null}
    </>
  )

  // Checkbox and Select name themselves (visible label inside the control), so they skip the separate Label below.
  let selfLabelled = false
  let control: React.ReactNode
  if (field.type === "boolean") {
    selfLabelled = true
    control = (
      <Input
        id={id}
        name={name}
        type="checkbox"
        value="on"
        label={label}
        defaultChecked={Boolean(defaultValue)}
        aria-describedby={describedBy}
      />
    )
  } else if (field.type === "textarea") {
    control = (
      <Textarea
        id={id}
        name={name}
        required={required}
        defaultValue={toInputValue(defaultValue)}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
      />
    )
  } else if (field.type === "select" || field.type === "relation") {
    const opts = options ?? []
    selfLabelled = true
    control = (
      <Select
        name={name}
        label={label}
        placeholder="—"
        required={required}
        defaultValue={toInputValue(defaultValue)}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
      >
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="">—</SelectItem>
          {opts.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  } else {
    control = (
      <Input
        id={id}
        name={name}
        type={INPUT_TYPES[field.type] ?? "text"}
        required={required}
        inputMode={field.type === "money" ? "decimal" : undefined}
        placeholder={field.type === "money" ? "DZD" : undefined}
        defaultValue={toInputValue(defaultValue)}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
      />
    )
  }

  return (
    <div className="flex flex-col gap-1.5">
      {selfLabelled ? null : (
        <Label htmlFor={id} className="text-sm font-medium">
          {labelContent}
        </Label>
      )}
      {control}
      {error ? (
        <p id={errorId} role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}
