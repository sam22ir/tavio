"use client"

import * as React from "react"
import { Checkbox as HeroCheckbox } from "@heroui/react"

// HeroUI Checkbox with its control, indicator and label wired up. It renders a real <input type="checkbox">, so in a <form>
// `name`/`value`/`form` submit through FormData like a native checkbox (value "on" unless `value` is set).
// `defaultChecked` makes it uncontrolled; `checked` + `onCheckedChange` controls it. `children` is the label (else pass aria-label).
type CheckboxProps = Omit<React.ComponentProps<typeof HeroCheckbox>, "children" | "isSelected" | "defaultSelected" | "isDisabled" | "isRequired" | "onChange"> & {
  children?: React.ReactNode
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (checked: boolean) => void
  disabled?: boolean
  required?: boolean
}

function Checkbox({ children, checked, defaultChecked, onCheckedChange, disabled, required, ...props }: CheckboxProps) {
  return (
    <HeroCheckbox
      isSelected={checked}
      defaultSelected={defaultChecked}
      onChange={onCheckedChange}
      isDisabled={disabled}
      isRequired={required}
      {...props}
    >
      <HeroCheckbox.Content>
        <HeroCheckbox.Control>
          <HeroCheckbox.Indicator />
        </HeroCheckbox.Control>
        {children}
      </HeroCheckbox.Content>
    </HeroCheckbox>
  )
}

export { Checkbox }
export type { CheckboxProps }
