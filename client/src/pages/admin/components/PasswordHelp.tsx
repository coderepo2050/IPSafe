import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { IconHelp, IconCheck, IconClose } from "@/lib/icons";

const DOS = [
  "Use at least 12 characters (longer is stronger)",
  "Mix UPPER & lowercase, numbers, and symbols",
  "Prefer a random string or a long passphrase",
  "Make it unique — not reused from another system",
];

const DONTS = [
  "Dictionary words, names, or company/app names",
  "Sequences or repeats (1234, abcd, aaaa)",
  "Personal info (birthdays, phone, email)",
  "Reusing an old or already-leaked password",
];

/**
 * Help affordance for manual passwords: click the icon to open a popover with
 * do's & don'ts. A popover (not a tooltip) is used because the content is too
 * large for a hover tooltip — the popover is collision-aware, height-bounded,
 * and renders above the dialog.
 */
export function PasswordHelp() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Password guidance"
          className="rounded-full text-muted-foreground transition-colors hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="button-password-help"
        >
          <IconHelp className="h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="end"
        sideOffset={6}
        collisionPadding={12}
        className="z-[1100] max-h-[min(60vh,22rem)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto p-3"
      >
        <p className="mb-2 text-sm font-semibold">Choosing a strong password</p>
        <ul className="space-y-1">
          {DOS.map((d) => (
            <li key={d} className="flex items-start gap-1.5 text-xs">
              <IconCheck className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" />
              <span>{d}</span>
            </li>
          ))}
        </ul>
        <div className="my-2 h-px bg-border" />
        <ul className="space-y-1">
          {DONTS.map((d) => (
            <li key={d} className="flex items-start gap-1.5 text-xs">
              <IconClose className="mt-0.5 h-3 w-3 shrink-0 text-red-500" />
              <span>{d}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
