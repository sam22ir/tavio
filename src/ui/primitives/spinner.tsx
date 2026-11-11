"use client"

import * as React from "react"
import { Spinner as HeroSpinner } from "@heroui/react"

// HeroUI Spinner: size (sm|md|lg|xl) and color (current|accent|...) are HeroUI's own props.
function Spinner(props: React.ComponentProps<typeof HeroSpinner>) {
  return <HeroSpinner data-slot="spinner" {...props} />
}

export { Spinner }
