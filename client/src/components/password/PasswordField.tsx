import { useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { IconView, IconHide } from "@/lib/icons";
import { MAX_PASSWORD_LENGTH } from "@/lib/passwordPolicy";

export function PasswordField({
  id,
  label,
  value,
  onChange,
  disabled,
  placeholder,
  autoComplete = "new-password",
  testId,
  hint,
  inputClassName,
  maxLength = MAX_PASSWORD_LENGTH,
}: {
  id: string;
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  autoComplete?: string;
  testId?: string;
  /** Optional node rendered to the right of the label (e.g. a help icon). */
  hint?: ReactNode;
  /** Extra classes for the input (e.g. a stronger border). */
  inputClassName?: string;
  /** Hard cap on length. Defaults to the password policy maximum. */
  maxLength?: number;
}) {
  const [show, setShow] = useState(false);
  return (
    // Right-click is suppressed inside this field, revealed or not — see
    // components/security/ContextMenuGuard.
    <div className="space-y-2" data-no-context-menu>
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {hint}
      </div>
      <div className="relative w-full">
        <Input
          id={id}
          type={show ? "text" : "password"}
          variant="modern"
          value={value}
          // `maxLength` refuses the keystroke once the cap is reached and
          // truncates pasted text, so nothing over the limit can be typed. The
          // slice is a belt-and-braces guard for autofill, which can set a value
          // programmatically without the browser applying `maxLength`.
          onChange={(e) => onChange(e.target.value.slice(0, maxLength))}
          maxLength={maxLength}
          disabled={disabled}
          placeholder={placeholder}
          className={cn("pr-12", inputClassName)}
          autoComplete={autoComplete}
          data-testid={testId}
        />
        <button
          type="button"
          className="absolute right-3 top-1/2 z-10 -translate-y-1/2 border-none bg-transparent p-0 text-muted-foreground hover:text-foreground"
          onClick={() => setShow((s) => !s)}
          disabled={disabled}
          tabIndex={-1}
          aria-label={show ? "Hide password" : "Show password"}
        >
          {show ? <IconHide className="h-5 w-5" /> : <IconView className="h-5 w-5" />}
        </button>
      </div>
    </div>
  );
}
