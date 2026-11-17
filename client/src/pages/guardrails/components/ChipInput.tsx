import { useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { IconClose } from "@/lib/icons";

interface ChipInputProps {
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  /** Optional transform applied to each entry before adding (e.g. uppercasing). */
  transform?: (raw: string) => string;
}

/** Tag-chip editor. Add on Enter or comma, remove via ✕ or Backspace on empty. */
export function ChipInput({
  value,
  onChange,
  placeholder,
  disabled,
  id,
  transform,
}: ChipInputProps) {
  const [draft, setDraft] = useState("");

  const addTokens = (raw: string) => {
    const tokens = raw
      .split(/[,\n]+/)
      .map((t) => (transform ? transform(t) : t).trim())
      .filter(Boolean);
    if (tokens.length === 0) return;
    const merged = Array.from(new Set([...value, ...tokens]));
    onChange(merged);
    setDraft("");
  };

  const removeAt = (index: number) => {
    onChange(value.filter((_, i) => i !== index));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addTokens(draft);
    } else if (e.key === "Backspace" && draft === "" && value.length > 0) {
      removeAt(value.length - 1);
    }
  };

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-1.5 rounded-md border border-input bg-background p-1.5",
        disabled && "opacity-60",
      )}
    >
      {value.map((chip, i) => (
        <Badge key={`${chip}-${i}`} variant="secondary" className="gap-1 pr-1 font-mono text-xs">
          {chip}
          {!disabled && (
            <button
              type="button"
              onClick={() => removeAt(i)}
              className="rounded-sm hover:bg-muted-foreground/20"
              aria-label={`Remove ${chip}`}
            >
              <IconClose className="h-3 w-3" />
            </button>
          )}
        </Badge>
      ))}
      <Input
        id={id}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => addTokens(draft)}
        placeholder={value.length === 0 ? placeholder : undefined}
        disabled={disabled}
        className="h-7 flex-1 border-0 p-0 px-1 shadow-none focus-visible:ring-0 min-w-[8rem]"
      />
    </div>
  );
}

export default ChipInput;
