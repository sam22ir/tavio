import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { TeamForm } from "./team-form"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.getAnimations ??= () => []
})

afterEach(cleanup)

const members = [
  { userId: "u1", name: "Amina" },
  { userId: "u2", name: "Karim" },
  { userId: "u3", name: "Sara" },
]

const data = (container: HTMLElement) => new FormData(container.querySelector("form") as HTMLFormElement)

describe("TeamForm on HeroUI controls", () => {
  it("submits id, name, leader and the repeated userIds of the checked members", () => {
    const { container } = render(
      <TeamForm team={{ id: "t1", name: "Sales", leaderId: "u2", memberIds: ["u1", "u3"] }} members={members} action={vi.fn()} />,
    )
    const d = data(container)
    expect(d.get("id")).toBe("t1")
    expect(d.get("name")).toBe("Sales")
    expect(d.get("leaderId")).toBe("u2")
    expect(d.getAll("userIds")).toEqual(["u1", "u3"])
  })

  it("a new team submits an empty leader and no members until some are chosen", () => {
    const { container } = render(<TeamForm members={members} action={vi.fn()} />)
    expect(data(container).get("leaderId")).toBe("")
    expect(data(container).getAll("userIds")).toEqual([])
    fireEvent.click(screen.getByLabelText("Karim"))
    expect(data(container).getAll("userIds")).toEqual(["u2"])
  })
})
