import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { IconChevronDown, IconChevronUp } from "@/lib/icons"

const inputVariants = cva(
  "flex w-full border bg-background px-3 py-2 text-base file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-50 md:text-sm transition-colors",
  {
    variants: {
      variant: {
        default: "h-10 rounded-md border-input",
        modern:
          "h-11 rounded-[var(--radius-input)] border-input/80 shadow-[var(--shadow-input)] focus-visible:ring-primary/15",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

const numberInputClasses =
  "pr-9 [appearance:textfield] [-moz-appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"

function setNumberInputValue(input: HTMLInputElement, next: number) {
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value",
  )?.set
  nativeInputValueSetter?.call(input, String(next))
  input.dispatchEvent(new Event("input", { bubbles: true }))
  input.dispatchEvent(new Event("change", { bubbles: true }))
}

function NumberInputSteppers({
  inputRef,
  disabled,
}: Readonly<{
  inputRef: React.RefObject<HTMLInputElement | null>
  disabled?: boolean
}>) {
  const stepValue = (direction: 1 | -1) => {
    const el = inputRef.current
    if (!el || disabled) return

    const step = el.step ? parseFloat(el.step) : 1
    const min = el.min !== "" ? parseFloat(el.min) : Number.NEGATIVE_INFINITY
    const max = el.max !== "" ? parseFloat(el.max) : Number.POSITIVE_INFINITY
    const current = el.value === "" ? 0 : parseFloat(el.value)
    if (Number.isNaN(current) || Number.isNaN(step)) return

    let next = current + direction * step
    const decimals = (step.toString().split(".")[1] || "").length
    if (decimals > 0) next = parseFloat(next.toFixed(decimals))
    next = Math.min(max, Math.max(min, next))
    setNumberInputValue(el, next)
  }

  return (
    <div className="cc-number-stepper pointer-events-none absolute inset-y-0 right-0 flex w-7 flex-col overflow-hidden rounded-r-md">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Increase value"
        disabled={disabled}
        onClick={() => stepValue(1)}
        className="cc-number-stepper-btn pointer-events-auto flex flex-1 items-center justify-center disabled:pointer-events-none disabled:opacity-40"
      >
        <IconChevronUp className="cc-number-stepper-icon h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Decrease value"
        disabled={disabled}
        onClick={() => stepValue(-1)}
        className="cc-number-stepper-btn cc-number-stepper-btn--down pointer-events-auto flex flex-1 items-center justify-center disabled:pointer-events-none disabled:opacity-40"
      >
        <IconChevronDown className="cc-number-stepper-icon h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
      </button>
    </div>
  )
}

export interface InputProps
  extends React.ComponentProps<"input">,
    VariantProps<typeof inputVariants> {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, variant, ...props }, ref) => {
    const innerRef = React.useRef<HTMLInputElement | null>(null)

    // Keep a ref to the latest forwarded ref so the callback ref below never
    // needs to be recreated when the parent's ref object changes identity.
    const latestRef = React.useRef(ref)
    React.useLayoutEffect(() => { latestRef.current = ref })

    const setRefs = React.useCallback(
      (node: HTMLInputElement | null) => {
        innerRef.current = node
        const r = latestRef.current
        if (typeof r === "function") r(node)
        else if (r) (r as React.MutableRefObject<HTMLInputElement | null>).current = node
      },
      [], // stable — reads latestRef on every call, no deps needed
    )

    if (type === "number") {
      return (
        <div className="relative w-full rounded-md">
          <input
            type="number"
            className={cn(inputVariants({ variant }), numberInputClasses, className)}
            ref={setRefs}
            {...props}
          />
          <NumberInputSteppers inputRef={innerRef} disabled={props.disabled} />
        </div>
      )
    }

    return (
      <input
        type={type}
        className={cn(inputVariants({ variant }), className)}
        ref={ref}
        {...props}
      />
    )
  },
)
Input.displayName = "Input"

export { Input, inputVariants }
