"use client"

import * as React from "react"
import { Drawer } from "@heroui/react"
import { useLocale } from "react-aria"
import { Slot } from "radix-ui"

import { cn } from "@/ui/lib/cn"

// Radix-shaped API (open/onOpenChange, asChild trigger and close) on top of HeroUI's Drawer, same pattern as dialog.tsx.

interface SheetState {
  open: boolean
  setOpen: (open: boolean) => void
}

const SheetContext = React.createContext<SheetState | null>(null)

function useSheet(): SheetState {
  const ctx = React.useContext(SheetContext)
  if (!ctx) throw new Error("Sheet parts must be rendered inside <Sheet>")
  return ctx
}

function Sheet({
  open,
  defaultOpen = false,
  onOpenChange,
  children,
}: {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
}) {
  const [inner, setInner] = React.useState(defaultOpen)
  const controlled = open !== undefined
  const current = controlled ? open : inner
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (!controlled) setInner(next)
      onOpenChange?.(next)
    },
    [controlled, onOpenChange]
  )
  const value = React.useMemo(() => ({ open: current, setOpen }), [current, setOpen])
  return <SheetContext.Provider value={value}>{children}</SheetContext.Provider>
}

function SheetTrigger({
  asChild = false,
  onClick,
  ...props
}: React.ComponentProps<"button"> & { asChild?: boolean }) {
  const { setOpen } = useSheet()
  const Comp = asChild ? Slot.Root : "button"
  return (
    <Comp
      data-slot="sheet-trigger"
      type="button"
      {...props}
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event)
        setOpen(true)
      }}
    />
  )
}

function SheetClose({
  asChild = false,
  onClick,
  ...props
}: React.ComponentProps<"button"> & { asChild?: boolean }) {
  const { setOpen } = useSheet()
  const Comp = asChild ? Slot.Root : "button"
  return (
    <Comp
      data-slot="sheet-close"
      type="button"
      {...props}
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event)
        setOpen(false)
      }}
    />
  )
}

type SheetSide = "start" | "end"

function SheetContent({
  className,
  children,
  side = "end",
  showCloseButton = true,
}: Omit<React.ComponentProps<"div">, "dir"> & {
  side?: SheetSide
  showCloseButton?: boolean
}) {
  const { open, setOpen } = useSheet()
  const { direction } = useLocale()
  // HeroUI's Drawer slides and drags along physical edges, but positions the panel with flex-start/end, which flip under dir="rtl".
  // So the content wrapper is forced to ltr (left/right then mean what they say) and the dialog restores rtl for its own content.
  // "start"/"end" are mapped to the physical side here.
  const rtl = direction === "rtl"
  const placement = (side === "start") === rtl ? "right" : "left"
  return (
    <Drawer.Backdrop isOpen={open} onOpenChange={setOpen}>
      <Drawer.Content placement={placement} className="[direction:ltr]">
        <Drawer.Dialog data-slot="sheet-content" data-side={side} className={cn("gap-4 p-0 rtl:[direction:rtl]", className)}>
          {children}
          {showCloseButton && <Drawer.CloseTrigger />}
        </Drawer.Dialog>
      </Drawer.Content>
    </Drawer.Backdrop>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sheet-header" className={cn("flex flex-col gap-1.5 p-4", className)} {...props} />
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="sheet-footer" className={cn("mt-auto flex flex-col gap-2 p-4", className)} {...props} />
}

function SheetTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return <Drawer.Heading data-slot="sheet-title" className={cn("font-semibold text-foreground", className)} {...props} />
}

function SheetDescription({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="sheet-description" className={cn("text-sm text-muted", className)} {...props} />
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
