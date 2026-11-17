import { useState } from "react";
import { Button } from "@/components/ui/button";
import { IconAI, IconCopy, IconCheck, IconClose } from "@/lib/icons";
import { generatePassword } from "@/utils/generatePassword";

/**
 * Optional "generate a strong password" helper for the admin dialogs.
 *
 * Generating fills the password fields (via `onGenerate`) and shows the value
 * once with a Copy button so the admin can hand it to the user — it is only in
 * the DOM transiently and is gone the moment the dialog closes. The admin is
 * never forced to use this; they can always type a password instead.
 */
export function PasswordGenerator({
  currentValue,
  disabled,
  onGenerate,
  onClear,
}: {
  currentValue: string;
  disabled?: boolean;
  onGenerate: (password: string) => void;
  /** Clears the password + confirm fields (and the reveal banner). */
  onClear: () => void;
}) {
  const [generated, setGenerated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleGenerate = () => {
    const pw = generatePassword();
    setGenerated(pw);
    setCopied(false);
    onGenerate(pw);
  };

  const handleClear = () => {
    setGenerated(null);
    setCopied(false);
    onClear();
  };

  const handleCopy = async () => {
    if (!generated) return;
    try {
      await navigator.clipboard.writeText(generated);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable — admin can still read the value */
    }
  };

  // Hide the reveal banner once the admin edits the fields away from the
  // generated value, so it never shows a stale/mismatched password.
  const showBanner = generated !== null && currentValue === generated;

  const canClear = currentValue.length > 0 || generated !== null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleGenerate}
          disabled={disabled}
          data-testid="button-generate-password"
        >
          <IconAI className="mr-2 h-4 w-4" />
          Generate strong password
        </Button>

        {canClear && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClear}
            disabled={disabled}
            className="text-muted-foreground hover:text-foreground"
            data-testid="button-clear-password"
          >
            <IconClose className="mr-1.5 h-4 w-4" />
            Clear
          </Button>
        )}
      </div>

      {showBanner && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2">
          <code className="truncate font-mono text-sm text-foreground" data-testid="text-generated-password">
            {generated}
          </code>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="shrink-0"
            onClick={handleCopy}
            data-testid="button-copy-password"
          >
            {copied ? (
              <>
                <IconCheck className="mr-1.5 h-4 w-4 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <IconCopy className="mr-1.5 h-4 w-4" />
                Copy
              </>
            )}
          </Button>
        </div>
      )}
    </div>
  );
}
