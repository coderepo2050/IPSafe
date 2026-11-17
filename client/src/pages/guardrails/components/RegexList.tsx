import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { IconAdd, IconClose } from "@/lib/icons";

interface RegexListProps {
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
}

type RowStatus = "match" | "no-match" | "invalid" | "idle";

function evaluate(pattern: string, sample: string): RowStatus {
  if (!pattern) return "idle";
  let re: RegExp;
  try {
    re = new RegExp(pattern);
  } catch {
    return "invalid";
  }
  if (!sample) return "idle";
  return re.test(sample) ? "match" : "no-match";
}

const STATUS_META: Record<RowStatus, { label: string; className: string }> = {
  match: { label: "✓ match", className: "text-emerald-600" },
  "no-match": { label: "– no match", className: "text-muted-foreground" },
  invalid: { label: "⚠ invalid", className: "text-destructive" },
  idle: { label: "", className: "" },
};

/** Editable list of regex patterns with a shared "test sample" box that shows
 *  per-row match / no-match / invalid status. */
export function RegexList({ value, onChange, disabled, placeholder }: RegexListProps) {
  const [sample, setSample] = useState("");

  const setRow = (index: number, next: string) => {
    const rows = [...value];
    rows[index] = next;
    onChange(rows);
  };
  const addRow = () => onChange([...value, ""]);
  const removeRow = (index: number) => onChange(value.filter((_, i) => i !== index));

  const statuses = useMemo(
    () => value.map((p) => evaluate(p, sample)),
    [value, sample],
  );

  return (
    <div className="space-y-2">
      {value.length === 0 && (
        <p className="text-xs text-muted-foreground">No patterns yet.</p>
      )}
      {value.map((pattern, i) => {
        const meta = STATUS_META[statuses[i]];
        return (
          <div key={i} className="flex items-center gap-2">
            <Input
              value={pattern}
              onChange={(e) => setRow(i, e.target.value)}
              placeholder={placeholder || "regular expression"}
              disabled={disabled}
              className="font-mono text-sm"
            />
            <span className={cn("w-24 shrink-0 text-right text-xs", meta.className)}>
              {meta.label}
            </span>
            {!disabled && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => removeRow(i)}
                aria-label="Remove pattern"
                className="h-8 w-8 shrink-0 text-destructive hover:text-destructive"
              >
                <IconClose className="h-4 w-4" />
              </Button>
            )}
          </div>
        );
      })}
      {!disabled && (
        <Button type="button" variant="outline" size="sm" onClick={addRow}>
          <IconAdd className="mr-2 h-4 w-4" />
          Add pattern
        </Button>
      )}
      <div className="space-y-1.5 pt-1">
        <Label className="text-xs text-muted-foreground">Test sample text</Label>
        <Input
          value={sample}
          onChange={(e) => setSample(e.target.value)}
          placeholder="Type sample text to test the patterns above…"
          disabled={disabled}
        />
      </div>
    </div>
  );
}

export default RegexList;
