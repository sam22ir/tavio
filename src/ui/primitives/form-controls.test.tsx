import { useState } from "react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { I18nProvider } from "@heroui/react"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"

import { Input } from "@/ui/primitives/input"
import { Label } from "@/ui/primitives/label"
import { DatePicker } from "@/ui/primitives/date-picker"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/primitives/select"

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.getAnimations ??= () => []
})

afterEach(cleanup)

const form = () => new FormData(screen.getByTestId("f") as HTMLFormElement)

describe("Select as a native <select> drop-in", () => {
  it("submits its value through FormData, uncontrolled and controlled", () => {
    function Controlled() {
      const [v, setV] = useState("b")
      return (
        <Select name="ctl" aria-label="ctl" value={v} onValueChange={setV}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="a">Alpha</SelectItem>
            <SelectItem value="b">Beta</SelectItem>
          </SelectContent>
        </Select>
      )
    }
    render(
      <form data-testid="f">
        <Select name="kind" label="Kind" defaultValue="time" required>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="event">Event</SelectItem>
            <SelectItem value="time">Time</SelectItem>
          </SelectContent>
        </Select>
        <Controlled />
      </form>
    )
    expect(form().get("kind")).toBe("time")
    expect(form().get("ctl")).toBe("b")
    expect(screen.getAllByText("Time").length).toBeGreaterThan(0)
  })
})

describe("DatePicker as an <input type=date> drop-in", () => {
  it("submits YYYY-MM-DD in FormData and reports changes as a native-style event", () => {
    const onChange = vi.fn()
    render(
      <form data-testid="f">
        <Input type="date" name="from" aria-label="from" defaultValue="2026-03-09" required min="2026-01-01" max="2026-12-31" />
        <Input type="date" name="empty" aria-label="empty" />
        <Input type="date" name="ctl" aria-label="ctl" value="2026-11-02" onChange={onChange} />
        <DatePicker name="bad" aria-label="bad" defaultValue="2026-02-31" />
      </form>
    )
    expect(form().get("from")).toBe("2026-03-09")
    expect(form().get("ctl")).toBe("2026-11-02")
    expect(form().has("empty")).toBe(true)
    expect(form().get("empty")).toBe("")
    expect(form().get("bad")).toBe("")
    expect(screen.getAllByRole("group", { name: "from" })).toHaveLength(1)
  })

  it("uses a Gregorian calendar in Arabic", () => {
    render(
      <I18nProvider locale="ar-SA">
        <form data-testid="f">
          <DatePicker name="d" aria-label="d" defaultValue="2026-03-09" />
        </form>
      </I18nProvider>
    )
    // ar-SA defaults to the Umm al-Qura calendar (year 1447); the primitive pins Gregorian.
    const text = screen.getByRole("group", { name: "d" }).textContent ?? ""
    expect(text).toContain("٢٠٢٦")
    expect(text).not.toContain("١٤٤٧")
    expect(form().get("d")).toBe("2026-03-09")
  })

  it("links an external <Label htmlFor> to the picker", () => {
    render(
      <>
        <Label htmlFor="due">Due</Label>
        <Input id="due" type="date" />
      </>
    )
    expect(screen.getByRole("group", { name: "Due" })).toBeTruthy()
  })
})

describe("Input type=checkbox routes to the HeroUI Checkbox", () => {
  it("keeps name/value/defaultChecked and calls onChange with checked", () => {
    const onChange = vi.fn()
    render(
      <form data-testid="f">
        <Input type="checkbox" name="active" label="Active" defaultChecked />
        <Input type="checkbox" name="opt" value="yes" label="Opt" onChange={onChange} />
        <Input type="checkbox" name="off" label="Off" />
      </form>
    )
    expect(form().get("active")).toBe("on")
    expect(form().has("off")).toBe(false)
    fireEvent.click(screen.getByLabelText("Opt"))
    expect(form().get("opt")).toBe("yes")
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0]![0].target).toMatchObject({ checked: true, name: "opt", value: "yes" })
  })
})

describe("native validation parity", () => {
  it("blocks submit for empty required / out-of-range date and empty required select", () => {
    const { rerender } = render(
      <form data-testid="f">
        <Input type="date" name="d" aria-label="d" required />
      </form>
    )
    const f = screen.getByTestId("f") as HTMLFormElement
    expect(f.checkValidity()).toBe(false)
    rerender(
      <form data-testid="f">
        <Input type="date" name="d" aria-label="d" required defaultValue="2027-01-01" min="2026-01-01" max="2026-12-31" />
      </form>
    )
    expect((screen.getByTestId("f") as HTMLFormElement).checkValidity()).toBe(false)
    cleanup()
    render(
      <form data-testid="f">
        <Input type="date" name="d" aria-label="d" required defaultValue="2026-05-05" min="2026-01-01" max="2026-12-31" />
        <Select name="s" aria-label="s" required defaultValue="a">
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="a">A</SelectItem>
          </SelectContent>
        </Select>
      </form>
    )
    expect((screen.getByTestId("f") as HTMLFormElement).checkValidity()).toBe(true)
    cleanup()
    render(
      <form data-testid="f">
        <Select name="s" aria-label="s" required>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="a">A</SelectItem>
          </SelectContent>
        </Select>
      </form>
    )
    expect((screen.getByTestId("f") as HTMLFormElement).checkValidity()).toBe(false)
  })

  it("submits an empty date as an empty string, like a native date input", () => {
    render(
      <form data-testid="f">
        <Input type="date" name="empty" aria-label="empty" />
      </form>
    )
    expect(form().has("empty")).toBe(true)
    expect(form().get("empty")).toBe("")
  })
})
