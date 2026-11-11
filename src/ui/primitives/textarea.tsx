"use client"

import * as React from "react"
import { TextArea as HeroTextArea } from "@heroui/react"
import { cn } from "@/ui/lib/cn"

// HeroUI's TextArea is React Aria's <TextArea>: a plain <textarea> with every native prop forwarded (name, defaultValue, ref, ...).
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <HeroTextArea
      data-slot="textarea"
      className={cn("flex field-sizing-content min-h-16 w-full text-base md:text-sm", className)}
      {...props}
    />
  )
}

export { Textarea }
