import { createRef, useState } from "react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"

import { Input } from "@/ui/primitives/input"
import { Textarea } from "@/ui/primitives/textarea"
import { Label } from "@/ui/primitives/label"
import { Checkbox } from "@/ui/primitives/checkbox"
import { Switch } from "@/ui/primitives/switch"
import { Badge } from "@/ui/primitives/badge"
import { StatusChip } from "@/ui/blocks/tint"
import { Avatar, AvatarFallback } from "@/ui/primitives/avatar"
import { Progress, Meter } from "@/ui/primitives/progress"
import { Tooltip } from "@/ui/primitives/tooltip"
import { Separator } from "@/ui/primitives/separator"
import { Spinner } from "@/ui/primitives/spinner"
import { Skeleton } from "@/ui/primitives/skeleton"
import { Button } from "@/ui/primitives/button"
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/ui/primitives/sheet"

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.getAnimations ??= () => []
})

afterEach(cleanup)

describe("form fields on HeroUI components", () => {
  it("keeps native form semantics (FormData, refs, required, disabled, form attribute)", () => {
    const inputRef = createRef<HTMLInputElement>()
    const areaRef = createRef<HTMLTextAreaElement>()
    render(
      <>
        <form data-testid="f">
          <Label htmlFor="a">A</Label>
          <Input id="a" name="a" defaultValue="one" required dir="ltr" ref={inputRef} />
          <Input name="b" type="number" defaultValue="2" />
          <Input name="off" defaultValue="x" disabled />
          <Textarea name="notes" defaultValue="hello" ref={areaRef} />
          <Checkbox name="agree" defaultChecked>
            Agree
          </Checkbox>
          <Checkbox name="no">No</Checkbox>
          <Switch name="flag" defaultChecked>
            Flag
          </Switch>
        </form>
        <Input name="outside" form="f2" defaultValue="o" />
        <form id="f2" data-testid="f2" />
      </>
    )
    const data = new FormData(screen.getByTestId("f") as HTMLFormElement)
    expect(data.get("a")).toBe("one")
    expect(data.get("b")).toBe("2")
    expect(data.get("notes")).toBe("hello")
    expect(data.get("agree")).toBe("on")
    expect(data.has("no")).toBe(false)
    expect(data.get("flag")).toBe("on")
    expect(data.has("off")).toBe(false)
    expect(new FormData(screen.getByTestId("f2") as HTMLFormElement).get("outside")).toBe("o")
    expect(inputRef.current).toBeInstanceOf(HTMLInputElement)
    expect(inputRef.current?.required).toBe(true)
    expect(inputRef.current?.getAttribute("dir")).toBe("ltr")
    expect(areaRef.current).toBeInstanceOf(HTMLTextAreaElement)
    expect(screen.getByText("A").tagName).toBe("LABEL")
    expect(screen.getByLabelText("A")).toBe(inputRef.current)
  })

  it("controlled value/onChange", () => {
    let seen = ""
    function Controlled() {
      const [v, setV] = useState("a")
      seen = v
      return <Input aria-label="c" value={v} onChange={(e) => setV(e.target.value)} />
    }
    render(<Controlled />)
    fireEvent.change(screen.getByLabelText("c"), { target: { value: "abc" } })
    expect(seen).toBe("abc")
    expect((screen.getByLabelText("c") as HTMLInputElement).value).toBe("abc")
  })

  it("keeps file inputs native", () => {
    render(<Input aria-label="f" type="file" />)
    expect(screen.getByLabelText("f").getAttribute("type")).toBe("file")
  })
})

describe("chips and sheet", () => {
  it("renders Badge and StatusChip as HeroUI chips", () => {
    render(
      <>
        <Badge>b</Badge>
        <StatusChip tint="success">paid</StatusChip>
        <StatusChip tint="violet">v</StatusChip>
      </>
    )
    expect(screen.getByText("b").closest("[data-slot=chip]")).not.toBeNull()
    expect(screen.getByText("paid").closest("[data-slot=chip]")?.className).toContain("chip--success")
    expect(screen.getByText("v").closest("[data-slot=chip]")?.className).toContain("bg-tint-violet")
  })

  it("opens and closes a Sheet", () => {
    render(
      <Sheet>
        <SheetTrigger>open</SheetTrigger>
        <SheetContent side="start">
          <SheetTitle>Menu</SheetTitle>
        </SheetContent>
      </Sheet>
    )
    expect(screen.queryByText("Menu")).toBeNull()
    fireEvent.click(screen.getByText("open"))
    expect(screen.getByText("Menu")).toBeTruthy()
  })
})

describe("new wrappers render", () => {
  it("renders avatar, progress, meter, tooltip, separator, spinner and skeleton", () => {
    const { container } = render(
      <>
        <Avatar>
          <AvatarFallback>JD</AvatarFallback>
        </Avatar>
        <Progress aria-label="Upload" value={40} showValue />
        <Meter aria-label="Stock" value={70} />
        <Tooltip content="Help">
          <Button>Hover</Button>
        </Tooltip>
        <Separator />
        <Spinner aria-label="Loading" />
        <Skeleton className="h-4 w-10" />
      </>
    )
    expect(screen.getByText("JD")).toBeTruthy()
    expect(screen.getByRole("progressbar", { name: "Upload" }).getAttribute("aria-valuenow")).toBe("40")
    expect(screen.getByRole("meter", { name: "Stock" }).getAttribute("aria-valuenow")).toBe("70")
    expect(screen.getByText("Hover")).toBeTruthy()
    expect(container.querySelector("[data-slot=separator]")).not.toBeNull()
    expect(container.querySelector("[data-slot=spinner]")).not.toBeNull()
    expect(container.querySelector("[data-slot=skeleton]")).not.toBeNull()
  })
})
