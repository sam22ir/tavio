"use client"

import * as React from "react"
import { Calendar, DateField, DatePicker as HeroDatePicker, I18nProvider } from "@heroui/react"
import { CalendarDate } from "@internationalized/date"
import { useLocale } from "react-aria-components"
import { cn } from "@/ui/lib/cn"

// Drop-in for `<input type="date" name=... defaultValue="YYYY-MM-DD" required min max>` on top of HeroUI's DatePicker (DateField + Calendar).
// Values in and out are always `YYYY-MM-DD` strings ("" = empty). With a `name` the picker submits that string through FormData
// (React Aria renders a hidden input), so server actions see the same format as a native date input.
// The calendar is always Gregorian (the app locales ar-DZ / fr-DZ / en-DZ keep Latin digits; `-u-ca-gregory` pins the calendar
// even if a locale would default to another one). Direction follows the provider locale; pass `dir="ltr"` to force LTR segments.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/

function parseIso(value: string | null | undefined): CalendarDate | null {
  const m = typeof value === "string" ? ISO_DATE.exec(value) : null
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new CalendarDate(y, mo, d)
  // CalendarDate constrains out-of-range parts (2026-02-31 -> 02-28); reject those so bad input reads as empty.
  return date.month === mo && date.day === d ? date : null
}

function withGregorian(locale: string): string {
  if (/-u-/.test(locale)) return locale.includes("-ca-") ? locale : `${locale}-ca-gregory`
  return `${locale}-u-ca-gregory`
}

/** The event-ish object passed to `onChange`, shaped like the bits of a native input change event call sites read. */
interface DatePickerChangeEvent {
  target: { id?: string; name?: string; value: string }
  currentTarget: { id?: string; name?: string; value: string }
}

interface DatePickerProps {
  id?: string
  name?: string
  form?: string
  /** `YYYY-MM-DD` ("" = empty). Makes the picker controlled. */
  value?: string
  /** `YYYY-MM-DD` initial value (uncontrolled). */
  defaultValue?: string
  /** Called with the new `YYYY-MM-DD` string ("" when cleared). */
  onValueChange?: (value: string) => void
  /** Native-style change handler: `e.target.value` is the `YYYY-MM-DD` string. */
  onChange?: (event: DatePickerChangeEvent) => void
  required?: boolean
  disabled?: boolean
  readOnly?: boolean
  /** Earliest / latest selectable day, `YYYY-MM-DD`. */
  min?: string
  max?: string
  autoFocus?: boolean
  className?: string
  dir?: "ltr" | "rtl" | "auto"
  "aria-label"?: string
  "aria-labelledby"?: string
  "aria-describedby"?: string
  "aria-invalid"?: boolean | "true" | "false"
}

function DatePicker({
  id,
  name,
  form,
  value,
  defaultValue,
  onValueChange,
  onChange,
  required,
  disabled,
  readOnly,
  min,
  max,
  autoFocus,
  className,
  dir,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: DatePickerProps) {
  const { locale } = useLocale()
  const generatedId = React.useId()
  const groupId = id ?? generatedId

  // An external `<Label htmlFor={id}>` cannot focus or name a React Aria group (it is not a form control), so when the caller gave
  // no explicit name, link that label to the group by aria-labelledby (set on the DOM node, nothing React renders is touched).
  const named = Boolean(ariaLabel || ariaLabelledBy)
  React.useEffect(() => {
    if (named || !id) return
    const label = Array.from(document.getElementsByTagName("label")).find((l) => l.htmlFor === id)
    const group = document.getElementById(id)
    if (!label || !group) return
    if (!label.id) label.id = `${id}-label`
    group.setAttribute("aria-labelledby", label.id)
    group.removeAttribute("aria-label")
  }, [named, id])

  const controlled = value !== undefined
  const emit = (next: CalendarDate | null) => {
    const str = next ? next.toString() : ""
    onValueChange?.(str)
    if (onChange) {
      const target = { id: groupId, name, value: str }
      onChange({ target, currentTarget: target })
    }
  }

  const accessibleName = ariaLabel ?? (ariaLabelledBy ? undefined : name ?? "date")

  const picker = (
    <I18nProvider locale={withGregorian(locale)}>
      <HeroDatePicker
        id={groupId}
        name={name}
        form={form}
        {...(controlled ? { value: parseIso(value) } : { defaultValue: parseIso(defaultValue) ?? undefined })}
        onChange={(next) => emit(next as CalendarDate | null)}
        isRequired={required}
        isDisabled={disabled}
        isReadOnly={readOnly}
        minValue={parseIso(min) ?? undefined}
        maxValue={parseIso(max) ?? undefined}
        autoFocus={autoFocus}
        aria-label={accessibleName}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        isInvalid={ariaInvalid === true || ariaInvalid === "true" ? true : undefined}
        shouldForceLeadingZeros
        data-slot="date-picker"
        className={cn("w-full min-w-0", className)}
      >
        <DateField.Group fullWidth className="min-h-11 text-base md:text-sm">
          <DateField.Input>{(segment) => <DateField.Segment segment={segment} />}</DateField.Input>
          <DateField.Suffix>
            <HeroDatePicker.Trigger>
              <HeroDatePicker.TriggerIndicator />
            </HeroDatePicker.Trigger>
          </DateField.Suffix>
        </DateField.Group>
        <HeroDatePicker.Popover>
          <Calendar aria-label={accessibleName ?? "date"}>
            <Calendar.Header>
              <Calendar.YearPickerTrigger>
                <Calendar.YearPickerTriggerHeading />
                <Calendar.YearPickerTriggerIndicator />
              </Calendar.YearPickerTrigger>
              <Calendar.NavButton slot="previous" />
              <Calendar.NavButton slot="next" />
            </Calendar.Header>
            <Calendar.Grid>
              <Calendar.GridHeader>{(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}</Calendar.GridHeader>
              <Calendar.GridBody>{(date) => <Calendar.Cell date={date} />}</Calendar.GridBody>
            </Calendar.Grid>
            <Calendar.YearPickerGrid>
              <Calendar.YearPickerGridBody>{({ year }) => <Calendar.YearPickerCell year={year} />}</Calendar.YearPickerGridBody>
            </Calendar.YearPickerGrid>
          </Calendar>
        </HeroDatePicker.Popover>
      </HeroDatePicker>
    </I18nProvider>
  )

  // `display: contents` keeps layout untouched while `dir` still inherits to the segments.
  return dir ? (
    <div dir={dir} className="contents">
      {picker}
    </div>
  ) : (
    picker
  )
}

export { DatePicker, parseIso as parseIsoDate }
export type { DatePickerProps, DatePickerChangeEvent }
