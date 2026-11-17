/**
 * Hint — instant hover tooltip for the guardrails pages.
 *
 * Replaces native `title=` attributes, which the browser shows only after a
 * ~1 s delay and won't re-show until the pointer leaves and returns. Renders
 * children untouched when there is no content, so callers can pass optional
 * API text straight through.
 */
import type { ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface HintProps {
  content?: ReactNode;
  children: ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  className?: string;
  /** Delay before opening; keep small. Card-sized triggers use a little more so
   *  sweeping the pointer across a grid doesn't flash every tooltip. */
  delay?: number;
  /** Wrap the trigger in a span. Needed when the child can be a disabled
   *  button, since disabled elements fire no pointer events. */
  wrap?: boolean;
}

export function Hint({ content, children, side = "top", className, delay = 0, wrap = false }: HintProps) {
  if (content === undefined || content === null || content === "") return <>{children}</>;
  return (
    <TooltipProvider delayDuration={delay} skipDelayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>
          {wrap ? <span className="inline-flex">{children}</span> : children}
        </TooltipTrigger>
        <TooltipContent side={side} className={cn("max-w-xs whitespace-pre-wrap break-words text-xs", className)}>
          {content}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
