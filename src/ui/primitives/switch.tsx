"use client"

import * as React from "react"
import { Switch as HeroSwitch } from "@heroui/react"

// HeroUI Switch with its control, thumb and label wired up. Renders a hidden checkbox input, so inside a <form> it submits
// `name` (value "on" unless `value` is set) when on, like a native checkbox. `children` is the label.
type SwitchProps = Omit<React.ComponentProps<typeof HeroSwitch>, "children" | "isSelected" | "defaultSelected" | "isDisabled" | "isRequired" | "onChange"> & {
  children?: React.ReactNode
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (checked: boolean) => void
  disabled?: boolean
  required?: boolean
}

function Switch({ children, checked, defaultChecked, onCheckedChange, disabled, required, ...props }: SwitchProps) {
  return (
    <HeroSwitch
      isSelected={checked}
      defaultSelected={defaultChecked}
      onChange={onCheckedChange}
      isDisabled={disabled}
      isRequired={required}
      {...props}
    >
      <HeroSwitch.Content>
        <HeroSwitch.Control>
          <HeroSwitch.Thumb />
        </HeroSwitch.Control>
        {children}
      </HeroSwitch.Content>
    </HeroSwitch>
  )
}

export { Switch }
export type { SwitchProps }
