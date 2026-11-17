import * as React from "react";
import { HelpCircle } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./tooltip";
import { cn } from "@/lib/utils";

interface HelpTooltipProps {
  content: React.ReactNode;
  children?: React.ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  className?: string;
  iconClassName?: string;
}

export function HelpTooltip({
  content,
  children,
  side = "top",
  className,
  iconClassName,
}: HelpTooltipProps) {
  // Hover opens it instantly; clicking the (i) icon pins it open until an
  // outside click or Escape. Radix on its own waits 700 ms on every hover and
  // closes the tooltip on click, which read as "slow" and "click does nothing".
  const [hovered, setHovered] = React.useState(false);
  const [pinned, setPinned] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const clickable = !children;

  React.useEffect(() => {
    if (!pinned) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || contentRef.current?.contains(target)) return;
      setPinned(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPinned(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [pinned]);

  return (
    <TooltipProvider delayDuration={0} skipDelayDuration={0}>
      <Tooltip
        open={hovered || pinned}
        onOpenChange={(next) => {
          setHovered(next);
          if (!next && !clickable) setPinned(false);
        }}
      >
        <TooltipTrigger asChild>
          {children || (
            <button
              ref={triggerRef}
              type="button"
              className={cn(
                "inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors",
                className
              )}
              aria-label="Help"
              aria-expanded={pinned}
              // preventDefault stops Radix's built-in close-on-press, and stops
              // a surrounding <label> from toggling its control.
              onPointerDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (pinned) {
                  setPinned(false);
                  setHovered(false);
                } else {
                  setPinned(true);
                }
              }}
            >
              <HelpCircle className={cn("w-4 h-4", iconClassName)} />
            </button>
          )}
        </TooltipTrigger>
        <TooltipContent ref={contentRef} side={side} className="max-w-xs">
          {typeof content === "string" ? (
            <p className="text-sm">{content}</p>
          ) : (
            content
          )}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export function ProfileNameHelpTooltip({ side = "top" }: { side?: "top" | "right" | "bottom" | "left" }) {
  return (
    <HelpTooltip
      side={side}
      iconClassName="w-3.5 h-3.5 text-blue-500 hover:text-blue-400"
      content={
        <div className="space-y-2 min-w-[200px]">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-400">
            Name Format Rules
          </p>
          <ul className="space-y-1">
            <li className="flex items-start gap-1.5 text-xs">
              <span className="text-green-400 shrink-0 font-bold">✓</span>
              <span>Letters, numbers, spaces, underscores &amp; hyphens</span>
            </li>
            <li className="flex items-start gap-1.5 text-xs">
              <span className="text-green-400 shrink-0 font-bold">✓</span>
              <span>Upper or lower case (e.g. CamelCase) allowed</span>
            </li>
            <li className="flex items-start gap-1.5 text-xs">
              <span className="text-green-400 shrink-0 font-bold">✓</span>
              <span>Must start with a letter</span>
            </li>
            <li className="flex items-start gap-1.5 text-xs">
              <span className="text-green-400 shrink-0 font-bold">✓</span>
              <span>3–60 characters long</span>
            </li>
            <li className="flex items-start gap-1.5 text-xs">
              <span className="text-red-400 shrink-0 font-bold">✗</span>
              <span>No leading, trailing or double spaces</span>
            </li>
            <li className="flex items-start gap-1.5 text-xs">
              <span className="text-red-400 shrink-0 font-bold">✗</span>
              <span>No special characters (/ \ : * ? &quot; &lt; &gt; |)</span>
            </li>
          </ul>
          <div className="border-t border-border pt-1.5">
            <span className="text-xs text-muted-foreground">e.g. </span>
            <code className="text-xs font-mono bg-muted px-1 py-0.5 rounded text-green-400">
              My Profile Name
            </code>
          </div>
        </div>
      }
    />
  );
}

export function DbNameHelpTooltip({ side = "top" }: { side?: "top" | "right" | "bottom" | "left" }) {
  return (
    <HelpTooltip
      side={side}
      iconClassName="w-3.5 h-3.5 text-blue-500 hover:text-blue-400"
      content={
        <div className="space-y-2 min-w-[200px]">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-400">
            Name Format Rules
          </p>
          <ul className="space-y-1">
            <li className="flex items-start gap-1.5 text-xs">
              <span className="text-green-400 shrink-0 font-bold">✓</span>
              <span>Lowercase letters, numbers &amp; underscores</span>
            </li>
            <li className="flex items-start gap-1.5 text-xs">
              <span className="text-green-400 shrink-0 font-bold">✓</span>
              <span>Must start with a letter</span>
            </li>
            <li className="flex items-start gap-1.5 text-xs">
              <span className="text-green-400 shrink-0 font-bold">✓</span>
              <span>3–40 characters long</span>
            </li>
            <li className="flex items-start gap-1.5 text-xs">
              <span className="text-red-400 shrink-0 font-bold">✗</span>
              <span>No spaces, uppercase, hyphens or special characters</span>
            </li>
          </ul>
          <div className="border-t border-border pt-1.5">
            <span className="text-xs text-muted-foreground">e.g. </span>
            <code className="text-xs font-mono bg-muted px-1 py-0.5 rounded text-green-400">
              my_profile_name
            </code>
          </div>
        </div>
      }
    />
  );
}
