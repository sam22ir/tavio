"use client"

import * as React from "react"
import { Separator as HeroSeparator } from "@heroui/react"

// HeroUI Separator: orientation, variant and isDecorative are HeroUI's own props.
function Separator(props: React.ComponentProps<typeof HeroSeparator>) {
  return <HeroSeparator data-slot="separator" {...props} />
}

export { Separator }
