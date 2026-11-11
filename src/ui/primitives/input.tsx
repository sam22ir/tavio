"use client"

import * as React from "react"
import { Input as HeroInput } from "@heroui/react"
import { inputVariants } from "@heroui/styles"
import { cn } from "@/ui/lib/cn"

// HeroUI's Input is React Aria's <Input>, which renders a plain <input> and forwards every native prop (name, defaultValue,
// required, form, ref, ...), so server-action forms and FormData behave as with a native input. It adds data-focused/hovered
// attributes for styling. Types HeroUI's field styles don't cover (checkbox, radio, file, ...) stay native.
const NATIVE_TYPES = new Set(["checkbox", "radio", "file", "hidden", "color", "range", "image", "submit", "reset", "button"])

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  if (type && NATIVE_TYPES.has(type)) {
    return (
      <input
        type={type}
        data-slot="input"
        className={cn(inputVariants({ variant: "primary" }), "min-h-11 w-full min-w-0 text-base md:text-sm", className)}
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
