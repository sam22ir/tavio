"use client"

import type { ReactNode } from "react"
import { Toast, toast as heroToast } from "@heroui/react"

// Toasts on HeroUI's Toast (global queue + <Toast.Provider>). `toast` keeps the call shapes the app used with sonner:
// toast.success(msg), toast.error(msg), toast.success(msg, { description }), and returns the toast id.

interface ToastOptions {
  /** Secondary line under the message; may be a node (e.g. a link). */
  description?: ReactNode
  /** Auto-dismiss delay in ms; 0 keeps the toast open. Defaults to HeroUI's 4000. */
  duration?: number
}

function opts({ description, duration }: ToastOptions = {}) {
  return { description, ...(duration === undefined ? {} : { timeout: duration }) }
}

const toast = Object.assign((message: ReactNode, options?: ToastOptions) => heroToast(message, opts(options)), {
  success: (message: ReactNode, options?: ToastOptions) => heroToast.success(message, opts(options)),
  // sonner's "error" is HeroUI's "danger".
  error: (message: ReactNode, options?: ToastOptions) => heroToast.danger(message, opts(options)),
  warning: (message: ReactNode, options?: ToastOptions) => heroToast.warning(message, opts(options)),
  info: (message: ReactNode, options?: ToastOptions) => heroToast.info(message, opts(options)),
  /** Close one toast by id, or all of them without an id. */
  dismiss: (id?: string) => (id === undefined ? heroToast.clear() : heroToast.close(id)),
})

/** Mounts the toast region. Render once, where the old sonner Toaster was. */
function Toaster() {
  return <Toast.Provider placement="bottom end" />
}

export { toast, Toaster }
export type { ToastOptions }
