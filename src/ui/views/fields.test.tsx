import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { FieldDef } from "@/core/entities/types"
import { FieldWidget } from "@/ui/views/fields"

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.getAnimations ??= () => []
})

afterEach(cleanup)

const OPTIONS = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta" },
]

const select = (name: string): FieldDef => ({ name, type: "select", label: name })
const relation = (name: string): FieldDef => ({ name, type: "relation", label: name })
const boolean = (name: string): FieldDef => ({ name, type: "boolean", label: name })

function data(container: HTMLElement) {
  return new FormData(container.querySelector("form") as HTMLFormElement)
}

describe("FieldWidget required marker", () => {
  const text = (name: string): FieldDef => ({ name, type: "text", label: name, required: true })

  it("required select/relation: label has no manual asterisk (HeroUI draws one via CSS), control is marked required", () => {
    const { container } = render(
      <form>
        <FieldWidget field={{ ...select("kind"), required: true }} label="Type" options={OPTIONS} />
        <FieldWidget field={{ ...relation("partnerId"), required: true }} label="Partner" options={OPTIONS} />
      </form>,
    )
    expect(container.querySelectorAll('[data-required="true"]').length).toBe(2)
    expect(container.querySelectorAll('[data-slot="required-mark"]').length).toBe(0)
    for (const label of Array.from(container.querySelectorAll("label"))) expect(label.textContent).not.toContain("*")
    expect(screen.getByText("Type")).toBeTruthy()
  })

  it("required text input: exactly one asterisk in its label", () => {
    const { container } = render(
      <form>
        <FieldWidget field={text("title")} label="Title" />
      </form>,
    )
    const label = container.querySelector("label") as HTMLElement
    expect(label.textContent).toBe("Title*")
    expect(container.querySelectorAll('[data-slot="required-mark"]').length).toBe(1)
  })
})

describe("FieldWidget submits the same FormData as the native controls", () => {
  it("select and relation: option value, or an empty string when nothing is chosen", () => {
    const { container } = render(
      <form>
        <FieldWidget field={select("kind")} label="Kind" defaultValue="b" options={OPTIONS} />
        <FieldWidget field={relation("partnerId")} label="Partner" options={OPTIONS} />
      </form>,
    )
    expect(data(container).get("kind")).toBe("b")
    expect(data(container).get("partnerId")).toBe("")
    expect(screen.getAllByText("Beta").length).toBeGreaterThan(0)
  })

  it("select: choosing an option changes the submitted value, and the empty entry clears it", () => {
    const { container } = render(
      <form>
        <FieldWidget field={select("kind")} label="Kind" defaultValue="a" options={OPTIONS} />
      </form>,
    )
    fireEvent.click(screen.getAllByRole("button")[0]!)
    fireEvent.click(screen.getByRole("option", { name: "Beta" }))
    expect(data(container).get("kind")).toBe("b")
    fireEvent.click(screen.getAllByRole("button")[0]!)
    fireEvent.click(screen.getByRole("option", { name: "—" }))
    expect(data(container).get("kind")).toBe("")
  })

  it("boolean: 'on' when checked, absent when not (like a native checkbox)", () => {
    const { container } = render(
      <form>
        <FieldWidget field={boolean("active")} label="Active" defaultValue />
        <FieldWidget field={boolean("archived")} label="Archived" defaultValue={false} />
      </form>,
    )
    expect(data(container).get("active")).toBe("on")
    expect(data(container).has("archived")).toBe(false)
    expect(screen.getByLabelText("Active")).toBeTruthy()
  })

  it("required relation: empty submits are blocked by native validation, also after picking the empty entry", () => {
    const { container } = render(
      <form>
        <FieldWidget field={{ ...relation("partnerId"), required: true }} label="Partner" defaultValue="a" options={OPTIONS} />
      </form>,
    )
    const form = container.querySelector("form") as HTMLFormElement
    expect(form.checkValidity()).toBe(true)
    fireEvent.click(screen.getAllByRole("button")[0]!)
    fireEvent.click(screen.getByRole("option", { name: "—" }))
    expect(data(container).get("partnerId")).toBe("")
    expect(form.checkValidity()).toBe(false)
  })

  it("required relation with a very long option list still submits its name and enforces required", () => {
    const many = Array.from({ length: 301 }, (_, i) => ({ value: `v${i}`, label: `Option ${i}` }))
    const { container } = render(
      <form>
        <FieldWidget field={{ ...relation("partnerId"), required: true }} label="Partner" defaultValue="v7" options={many} />
      </form>,
    )
    const form = container.querySelector("form") as HTMLFormElement
    expect(data(container).get("partnerId")).toBe("v7")
    expect(form.checkValidity()).toBe(true)
    cleanup()
    const empty = render(
      <form>
        <FieldWidget field={{ ...relation("partnerId"), required: true }} label="Partner" options={many} />
      </form>,
    )
    const emptyForm = empty.container.querySelector("form") as HTMLFormElement
    expect(emptyForm.checkValidity()).toBe(false)
  })
})
