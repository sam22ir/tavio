"use client"

import * as React from "react"
import { Avatar as HeroAvatar } from "@heroui/react"

// Thin wrappers over HeroUI's Avatar parts: <Avatar><AvatarImage src alt /><AvatarFallback>JD</AvatarFallback></Avatar>.
// Props (size, color, variant, className, ...) are HeroUI's own.

type AvatarProps = React.ComponentProps<typeof HeroAvatar>
type AvatarImageProps = React.ComponentProps<typeof HeroAvatar.Image>
type AvatarFallbackProps = React.ComponentProps<typeof HeroAvatar.Fallback>

function Avatar(props: AvatarProps) {
  return <HeroAvatar {...props} />
}

function AvatarImage(props: AvatarImageProps) {
  return <HeroAvatar.Image {...props} />
}

function AvatarFallback(props: AvatarFallbackProps) {
  return <HeroAvatar.Fallback {...props} />
}

export { Avatar, AvatarImage, AvatarFallback }
export type { AvatarProps, AvatarImageProps, AvatarFallbackProps }
