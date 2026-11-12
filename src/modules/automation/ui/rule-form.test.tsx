import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { RuleForm } from "./rule-form"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.getAnimations ??= () => []
})

afterEach(cleanup)

function formData(container: HTMLElement) {
  return Object.fromEntries(new FormData(container.querySelector("form") as HTMLFormElement).entries())
}

describe("RuleForm on HeroUI controls", () => {
  it("submits the same field names and values as the native form", () => {
    const { container } = render(
      <RuleForm
        action={vi.fn()}
        defaults={{
          id: "r1",
          name: "Chase",
          kind: "time",
          timeEntity: "credit_contract",
          dateField: "stage_entered_at",
          delayDays: 3,
          condField: "totalCents",
          condOp: "gt",
          condValue: "100",
          action: "launch_activity_plan",
          entity: "sales.order",
          recordIdField: "id",
          planId: "p1",
          ownerField: "ownerId",
          cancelPrevious: true,
          active: true,
        }}
      />
    )
    const data = formData(container)
    expect(data).toMatchObject({
      id: "r1",
      name: "Chase",
      kind: "time",
      dateField: "stage_entered_at",
      delayDays: "3",
      condField: "totalCents",
      condOp: "gt",
      condValue: "100",
      action: "launch_activity_plan",
      entity: "sales.order",
      recordIdField: "id",
      planId: "p1",
      ownerField: "ownerId",
      cancelPrevious: "on",
      active: "on",
    })
    expect(data.timeEntity).toBe("credit_contract")
    expect(container.querySelectorAll("input:not([type=hidden]), select, textarea, label").length).toBeGreaterThan(0)
    expect(screen.getByLabelText("fields.name")).toBeTruthy()
  })

  it("defaults to the event kind with its first trigger and unchecked-free checkboxes", () => {
    const { container } = render(<RuleForm action={vi.fn()} defaults={{ action: "webhook", url: "https://x.test", active: false }} />)
    const data = formData(container)
    expect(data.kind).toBe("event")
    expect(data.triggerEvent).toBeTruthy()
    expect(data.action).toBe("webhook")
    expect(data.url).toBe("https://x.test")
    expect("active" in data).toBe(false)
  })
})
