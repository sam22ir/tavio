"use client"

import * as React from "react"
import { Input as HeroInput } from "@heroui/react"
import { inputVariants } from "@heroui/styles"
import { cn } from "@/ui/lib/cn"
import { Checkbox } from "@/ui/primitives/checkbox"
import { DatePicker } from "@/ui/primitives/date-picker"

// HeroUI's Input is React Aria's <Input>, which renders a plain <input> and forwards every native prop (name, defaultValue,
// required, form, ref, ...), so server-action forms and FormData behave as with a native input. It adds data-focused/hovered
// attributes for styling. Per type:
//  - checkbox: HeroUI Checkbox (a real <input type="checkbox">). name/value/defaultChecked/checked/disabled/required/form carry over;
//    onChange receives a minimal event ({ target: { checked, name, value } }). Give it a name with `label` (visible) or aria-label.
//  - date: HeroUI DatePicker. Values stay "YYYY-MM-DD" strings (value/defaultValue/min/max/name); onChange gets { target: { value, name } }.
//  - file: stays a native <input type="file"> (ref/FormData/files unchanged) with a HeroUI-styled file-selector button.
//  - hidden, radio, color, range, image and button types stay native; everything else is HeroUI's field input.
const NATIVE_TYPES = new Set(["radio", "file", "hidden", "color", "range", "image", "submit", "reset", "button"])

type InputProps = React.ComponentProps<"input"> & {
  /** Visible label for `type="checkbox"` (ignored for other types). */
  label?: React.ReactNode
}

const FILE_BUTTON =
  "file:me-3 file:inline-flex file:min-h-8 file:cursor-pointer file:items-center file:rounded-full file:border-0 file:bg-default file:px-4 file:text-sm file:font-medium file:text-default-foreground hover:file:bg-default-hover"

function Input({ className, type, label, ...props }: InputProps) {
  if (type === "checkbox") {
    const { id, name, value, defaultChecked, checked, onChange, disabled, required, form, autoFocus, ...rest } = props
    return (
      <Checkbox
        id={id}
        name={name}
        form={form}
        value={value === undefined ? undefined : String(value)}
        defaultChecked={defaultChecked}
        checked={checked}
        disabled={disabled}
        required={required}
        autoFocus={autoFocus}
        className={className}
        aria-label={rest["aria-label"]}
        aria-labelledby={rest["aria-labelledby"]}
        aria-describedby={rest["aria-describedby"]}
        onCheckedChange={
          onChange
            ? (next) => {
                const target = { checked: next, name, value: value === undefined ? "on" : String(value), id }
                onChange({ target, currentTarget: target } as unknown as React.ChangeEvent<HTMLInputElement>)
              }
            : undefined
        }
      >
        {label}
      </Checkbox>
    )
  }
  if (type === "date") {
    const { id, name, form, value, defaultValue, onChange, required, disabled, readOnly, min, max, autoFocus, dir, ...rest } = props
    return (
      <DatePicker
        id={id}
        name={name}
        form={form}
        value={value === undefined ? undefined : String(value)}
        defaultValue={defaultValue === undefined ? undefined : String(defaultValue)}
        onChange={onChange ? (e) => onChange(e as unknown as React.ChangeEvent<HTMLInputElement>) : undefined}
        required={required}
        disabled={disabled}
        readOnly={readOnly}
        min={min === undefined ? undefined : String(min)}
        max={max === undefined ? undefined : String(max)}
        autoFocus={autoFocus}
        dir={dir === "ltr" || dir === "rtl" || dir === "auto" ? dir : undefined}
        className={className}
        aria-label={rest["aria-label"]}
        aria-labelledby={rest["aria-labelledby"]}
        aria-describedby={rest["aria-describedby"]}
        aria-invalid={rest["aria-invalid"] === true || rest["aria-invalid"] === "true"}
      />
    )
  }
  if (type && NATIVE_TYPES.has(type)) {
    return (
      <input
        type={type}
        data-slot="input"
        className={cn(inputVariants({ variant: "primary" }), "min-h-11 w-full min-w-0 text-base md:text-sm", type === "file" && FILE_BUTTON, className)}
        {...props}
      />
    )
  }
  return (
    <HeroInput
      type={type}
      data-slot="input"
      className={cn("min-h-11 w-full min-w-0 text-base md:text-sm", className)}
      {...props}
    />
  )
}

export { Input }
export type { InputProps }
