import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { AlertCircle } from "lucide-react";

import { cn } from "@/lib/utils";

/** How long the validation bubble stays visible each time it is revealed. */
const VISIBLE_MS = 5000;

const REVEAL_EVENT = "field-error:reveal";

/**
 * Re-shows the bubble on every field that currently has an error. Call it when
 * a save is blocked, so the user sees why even if the bubble already timed out.
 */
export function revealFieldErrors(): void {
  window.dispatchEvent(new Event(REVEAL_EVENT));
}

interface FieldErrorPopoverProps {
  /** Validation message; empty/undefined means the field is valid. */
  error?: string | null;
  children: React.ReactNode;
  className?: string;
}

/**
 * Wraps an input and shows its validation message as a floating bubble above
 * the field for 5 seconds, instead of inline red text. The field keeps a red
 * border while the error stands, and the bubble comes back on hover/focus.
 */
export function FieldErrorPopover({ error, children, className }: FieldErrorPopoverProps) {
  const [open, setOpen] = React.useState(false);
  const timer = React.useRef<number>();

  const reveal = React.useCallback(() => {
    if (!error) return;
    setOpen(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(false), VISIBLE_MS);
  }, [error]);

  React.useEffect(() => {
    if (error) reveal();
    else setOpen(false);
  }, [error, reveal]);

  React.useEffect(() => {
    window.addEventListener(REVEAL_EVENT, reveal);
    return () => window.removeEventListener(REVEAL_EVENT, reveal);
  }, [reveal]);

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <PopoverPrimitive.Root open={open && !!error}>
      <PopoverPrimitive.Anchor asChild>
        <div
          className={cn(
            "relative",
            error && "[&_input]:border-destructive [&_input]:focus-visible:ring-destructive/40",
            className,
          )}
          onMouseEnter={reveal}
          onFocus={reveal}
          aria-invalid={!!error || undefined}
        >
          {children}
        </div>
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="top"
          align="start"
          sideOffset={6}
          role="alert"
          // Keep typing focus in the input; the bubble is informational only.
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onPointerDownOutside={() => setOpen(false)}
          onEscapeKeyDown={() => setOpen(false)}
          className={cn(
            "z-50 max-w-[min(22rem,var(--radix-popover-trigger-width))] rounded-lg border border-destructive/30",
            "bg-background/95 px-3 py-2 text-xs text-foreground shadow-lg backdrop-blur",
            "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
            "data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-1 data-[state=closed]:zoom-out-95",
          )}
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
            <span className="leading-snug">{error}</span>
          </div>
          <PopoverPrimitive.Arrow className="fill-background stroke-destructive/30" width={10} height={5} />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
