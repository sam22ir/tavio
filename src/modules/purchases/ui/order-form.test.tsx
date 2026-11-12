import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { OrderForm } from "./order-form"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
vi.mock("@/ui/primitives/toast", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.getAnimations ??= () => []
})

afterEach(cleanup)

const props = {
  action: vi.fn(),
  partners: [{ value: "p1", label: "Acme" }],
  products: [{ value: "pr1", label: "Widget", name: "Widget", costDzd: "12.50" }],
  taxes: [{ value: "t1", label: "TVA 19" }],
}

const data = (container: HTMLElement) => Object.fromEntries(new FormData(container.querySelector("form") as HTMLFormElement).entries())

describe("purchases OrderForm on HeroUI controls", () => {
  it("submits every named field, with empty strings for untouched selects (as the native form did)", () => {
    const { container } = render(<OrderForm {...props} />)
    const d = data(container)
    for (const key of ["partnerId", "expectedDate", "note", "line-0-productId", "line-0-description", "line-0-quantity", "line-0-unitPrice", "line-0-taxId", "line-2-taxId"]) {
      expect(d, key).toHaveProperty(key, "")
    }
  })

  it("picking a partner and a product submits their ids and prefills description and unit price", () => {
    const { container } = render(<OrderForm {...props} />)
    const triggers = screen.getAllByRole("button").filter((b) => b.getAttribute("aria-haspopup") === "listbox")
    fireEvent.click(triggers[0]!)
    fireEvent.click(screen.getByRole("option", { name: "Acme" }))
    fireEvent.click(screen.getAllByRole("button").filter((b) => b.getAttribute("aria-haspopup") === "listbox")[1]!)
    fireEvent.click(screen.getByRole("option", { name: "Widget" }))
    const d = data(container)
    expect(d.partnerId).toBe("p1")
    expect(d["line-0-productId"]).toBe("pr1")
    expect(d["line-0-description"]).toBe("Widget")
    expect(d["line-0-unitPrice"]).toBe("12.50")
    expect(d["line-0-taxId"]).toBe("")
  })
})
