"use client"

import * as React from "react"
import { ListBox, Select as HeroSelect } from "@heroui/react"
import { cn } from "@/ui/lib/cn"
import { Label } from "@/ui/primitives/label"

// Radix-shaped API (value/onValueChange, Trigger/Value/Content/Item) on top of HeroUI's Select + ListBox.
// Drop-in for a native `<select name=... defaultValue=... required>` in server-action forms: with `name`, React Aria renders a
// hidden native <select> inside the form, so FormData carries the selected item's `value` (the SelectItem `value`, e.g. "eq").
// Uncontrolled with `defaultValue`; controlled with `value` + `onValueChange` (`value=""` shows the placeholder).
// A native select with no defaultValue silently submits its first option; this one submits "" until the user picks, so pass `defaultValue`.
// `label` renders a visible Label wired to the trigger (click focuses it); without it pass `aria-label`/`aria-labelledby`.

function Select({
  value,
  defaultValue,
  onValueChange,
  disabled,
  required,
  name,
  form,
  id,
  placeholder,
  label,
  className,
  children,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  disabled?: boolean
  required?: boolean
  name?: string
  form?: string
  id?: string
  placeholder?: string
  label?: React.ReactNode
  className?: string
  children: React.ReactNode
  "aria-label"?: string
  "aria-labelledby"?: string
  "aria-describedby"?: string
  "aria-invalid"?: boolean | "true" | "false"
}) {
  return (
    <HeroSelect
      data-slot="select"
      fullWidth
      id={id}
      className={className}
      placeholder={placeholder}
      aria-label={ariaLabel ?? (ariaLabelledBy || label ? undefined : name ?? "select")}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      isInvalid={ariaInvalid === true || ariaInvalid === "true" ? true : undefined}
      selectedKey={value === undefined ? undefined : value === "" ? null : value}
      defaultSelectedKey={defaultValue === "" ? undefined : defaultValue}
      onSelectionChange={(key) => {
        if (key !== null) onValueChange?.(String(key))
      }}
      isDisabled={disabled}
      isRequired={required}
      name={name}
      form={form}
    >
      {label ? <Label>{label}</Label> : null}
      {children}
    </HeroSelect>
  )
}

function SelectTrigger({ className, children }: React.ComponentProps<"button">) {
  return (
    <HeroSelect.Trigger data-slot="select-trigger" className={cn("min-h-11", className)}>
      {children}
      <HeroSelect.Indicator />
    </HeroSelect.Trigger>
  )
}

function SelectValue({ placeholder }: { placeholder?: string }) {
  return <HeroSelect.Value data-slot="select-value">{placeholder ? ({ isPlaceholder, defaultChildren }) => (isPlaceholder ? placeholder : defaultChildren) : undefined}</HeroSelect.Value>
}

function SelectContent({ children }: React.ComponentProps<"div">) {
  return (
    <HeroSelect.Popover data-slot="select-content">
      <ListBox>{children}</ListBox>
    </HeroSelect.Popover>
  )
}

function SelectItem({ value, children, className }: { value: string; children: React.ReactNode; className?: string }) {
  return (
    <ListBox.Item
      id={value}
      textValue={typeof children === "string" ? children : value}
      data-slot="select-item"
      className={className}
    >
      {children}
      <ListBox.ItemIndicator />
    </ListBox.Item>
  )
}

export { Select, SelectContent, SelectItem, SelectTrigger, SelectValue }
